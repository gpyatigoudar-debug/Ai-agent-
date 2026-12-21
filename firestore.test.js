const {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
} = require("@firebase/rules-unit-testing");
const { test, before, after, beforeEach } = require("node:test");
const fs = require("node:fs");

let testEnv;
const PROJECT_ID = process.env.GCP_PROJECT || "demo-no-project";
const ALICE_UID = "alice_123";
const BOB_UID = "bob_456";

const [emulatorHost, emulatorPortStr] = (
  process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8085"
).split(":");
const emulatorPort = parseInt(emulatorPortStr, 10);

before(async () => {
  const rules = fs.readFileSync("./firestore.rules", "utf8");
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules,
      host: emulatorHost,
      port: emulatorPort,
    },
  });
});

after(async () => {
  if (testEnv) {
    await testEnv.cleanup();
  }
});

beforeEach(async () => {
  if (testEnv) {
    await testEnv.clearFirestore();
  }
});

test("Unauthenticated user cannot read or write user folders or entries", async () => {
  const unauthDb = testEnv.unauthenticatedContext().firestore();
  const now = new Date(Date.now() - 1000);
  await assertFails(
    unauthDb.collection("users").doc(ALICE_UID).collection("folders").get()
  );
  await assertFails(
    unauthDb.collection("users").doc(ALICE_UID).collection("entries").get()
  );
  await assertFails(
    unauthDb
      .collection("users")
      .doc(ALICE_UID)
      .collection("folders")
      .doc("folder_1")
      .set({
        userId: ALICE_UID,
        name: "Work",
        colorHex: "#22D3EE",
        createdAt: now,
        updatedAt: now,
      })
  );
});

test("Owner can create, update, list, and delete folders; cross-user blocked", async () => {
  const aliceDb = testEnv.authenticatedContext(ALICE_UID).firestore();
  const bobDb = testEnv.authenticatedContext(BOB_UID).firestore();
  const created = new Date(Date.now() - 10000);
  const updated = new Date(Date.now() - 1000);

  const folderRef = aliceDb
    .collection("users")
    .doc(ALICE_UID)
    .collection("folders")
    .doc("folder_work");

  await assertSucceeds(
    folderRef.set({
      userId: ALICE_UID,
      name: "Product Launches",
      colorHex: "#22D3EE",
      createdAt: created,
      updatedAt: created,
    })
  );

  await assertSucceeds(
    aliceDb.collection("users").doc(ALICE_UID).collection("folders").get()
  );

  await assertSucceeds(
    folderRef.update({
      name: "Q1 Launches",
      colorHex: "#6366F1",
      updatedAt: updated,
    })
  );

  // Reject immutable createdAt change
  await assertFails(
    folderRef.update({
      createdAt: updated,
      updatedAt: updated,
    })
  );

  // Reject invalid hex color
  await assertFails(
    folderRef.update({
      colorHex: "not-a-hex",
      updatedAt: updated,
    })
  );

  // Reject cross-user access
  await assertFails(
    bobDb
      .collection("users")
      .doc(ALICE_UID)
      .collection("folders")
      .doc("folder_work")
      .get()
  );
  await assertFails(
    bobDb
      .collection("users")
      .doc(ALICE_UID)
      .collection("folders")
      .doc("folder_work")
      .delete()
  );

  await assertSucceeds(folderRef.delete());
});

test("Workspace entries match Kotlin payloads, reject shadow keys and future timestamps", async () => {
  const aliceDb = testEnv.authenticatedContext(ALICE_UID).firestore();
  const created = new Date(Date.now() - 10000);
  const updated = new Date(Date.now() - 1000);

  const entryRef = aliceDb
    .collection("users")
    .doc(ALICE_UID)
    .collection("entries")
    .doc("entry_1");

  await assertSucceeds(
    entryRef.set({
      userId: ALICE_UID,
      entryType: "TEXT",
      title: "Architecture Summary",
      prompt: "Summarize modular Compose architecture",
      outputText: "Keep screens stateless and route via ViewModel.",
      modelUsed: "gemini-4-hydrogen",
      folderId: "folder_work",
      tags: ["compose", "architecture"],
      category: "Engineering",
      latencyMs: 1420,
      starred: false,
      status: "ANSWERED",
      createdAt: created,
      updatedAt: created,
    })
  );

  // Partial update allowed fields only
  await assertSucceeds(
    entryRef.update({
      starred: true,
      tags: ["compose", "android"],
      updatedAt: updated,
    })
  );

  // Reject shadow field
  await assertFails(
    aliceDb
      .collection("users")
      .doc(ALICE_UID)
      .collection("entries")
      .doc("entry_shadow")
      .set({
        id: "entry_shadow",
        userId: ALICE_UID,
        entryType: "TEXT",
        title: "Shadow",
        prompt: "p",
        outputText: "o",
        modelUsed: "gemini-4-hydrogen",
        tags: [],
        category: "General",
        latencyMs: 100,
        starred: false,
        status: "ANSWERED",
        createdAt: created,
        updatedAt: created,
      })
  );

  // Reject future timestamp
  await assertFails(
    aliceDb
      .collection("users")
      .doc(ALICE_UID)
      .collection("entries")
      .doc("entry_future")
      .set({
        userId: ALICE_UID,
        entryType: "TEXT",
        title: "Future",
        prompt: "p",
        outputText: "o",
        modelUsed: "gemini-4-hydrogen",
        tags: [],
        category: "General",
        latencyMs: 100,
        starred: false,
        status: "ANSWERED",
        createdAt: new Date(Date.now() + 60000),
        updatedAt: created,
      })
  );

  // Reject changing entryType on update
  await assertFails(
    entryRef.update({
      entryType: "IMAGE",
      updatedAt: updated,
    })
  );
});

test("Shared outputs forbid listing, allow active get by link ID, block revoked links", async () => {
  const aliceDb = testEnv.authenticatedContext(ALICE_UID).firestore();
  const bobDb = testEnv.authenticatedContext(BOB_UID).firestore();
  const created = new Date(Date.now() - 5000);
  const futureExpiry = new Date(Date.now() + 86400 * 1000 * 7);

  const shareRef = aliceDb.collection("sharedOutputs").doc("share_abc123");

  await assertSucceeds(
    shareRef.set({
      ownerId: ALICE_UID,
      entryType: "TEXT",
      title: "Shared Output",
      prompt: "Create a pitch",
      contentPreview: "Aether Studio unifies text, image, and voice.",
      tags: ["pitch"],
      revoked: false,
      expiresAt: futureExpiry,
      createdAt: created,
      updatedAt: created,
    })
  );

  // Listing forbidden for everyone
  await assertFails(aliceDb.collection("sharedOutputs").get());
  await assertFails(bobDb.collection("sharedOutputs").get());

  // Direct get allowed for another user while active
  await assertSucceeds(bobDb.collection("sharedOutputs").doc("share_abc123").get());

  // Non-owner cannot revoke or edit
  await assertFails(
    bobDb
      .collection("sharedOutputs")
      .doc("share_abc123")
      .update({ revoked: true, updatedAt: new Date(Date.now() - 1000) })
  );

  // Owner revokes link
  await assertSucceeds(
    shareRef.update({ revoked: true, updatedAt: new Date(Date.now() - 1000) })
  );

  // Non-owner blocked once revoked; owner still allowed
  await assertFails(bobDb.collection("sharedOutputs").doc("share_abc123").get());
  await assertSucceeds(shareRef.get());
});

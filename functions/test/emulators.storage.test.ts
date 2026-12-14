import {readFileSync} from "node:fs";
import {resolve} from "node:path";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import {afterAll, describe, it} from "vitest";
import {FACTORY_PROJECT_ID} from "../src/config";

const storageEmulatorHost = process.env.STORAGE_EMULATOR_HOST;

describe.skipIf(!storageEmulatorHost)("Storage rules (INV-007)", () => {
  let testEnv: RulesTestEnvironment | undefined;

  afterAll(async () => {
    await testEnv?.cleanup();
  });

  it("restricts client uploads to owner prefix and safe content types", {timeout: 20_000}, async () => {
    const [host, portRaw] = (storageEmulatorHost ?? "127.0.0.1:9199").split(":");
    const projectId = process.env.FB_PROJECT_ID ?? FACTORY_PROJECT_ID;
    testEnv = await initializeTestEnvironment({
      projectId: `${projectId}-storage-rules`,
      storage: {
        rules: readFileSync(resolve(__dirname, "../../storage.rules"), "utf8"),
        host,
        port: Number(portRaw),
      },
    });

    const owner = testEnv.authenticatedContext("user-1").storage();
    const stranger = testEnv.authenticatedContext("user-2").storage();
    const anon = testEnv.unauthenticatedContext().storage();

    const upload = (
      storage: typeof owner,
      objectPath: string,
      data: string,
      contentType: string
    ) => Promise.resolve(storage.ref(objectPath).putString(data, "raw", {contentType}));

    // Owner may upload safe content types under users/{uid}/**
    await assertSucceeds(upload(owner, "users/user-1/avatar.png", "png-bytes", "image/png"));
    await assertSucceeds(owner.ref("users/user-1/avatar.png").getDownloadURL());

    // Dangerous content types are rejected even for the owner
    await assertFails(upload(owner, "users/user-1/xss.svg", "<svg/>", "image/svg+xml"));
    await assertFails(upload(owner, "users/user-1/page.html", "<html></html>", "text/html"));
    await assertFails(
      upload(owner, "users/user-1/app.js", "alert(1)", "application/javascript")
    );

    // Strangers cannot read or write another user's prefix
    await assertFails(upload(stranger, "users/user-1/evil.png", "png-bytes", "image/png"));
    await assertFails(stranger.ref("users/user-1/avatar.png").getDownloadURL());

    // Public prefix denies client writes; unlisted paths deny all
    await assertFails(upload(owner, "public/banner.png", "png-bytes", "image/png"));
    await assertFails(upload(anon, "private/secret.txt", "nope", "text/plain"));
  });
});

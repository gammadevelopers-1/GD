import { createECDH } from "node:crypto";
import { pathToFileURL } from "node:url";

export function newPushKey() {
  const curve = createECDH("prime256v1");
  curve.generateKeys();
  const key = curve.getPrivateKey();
  return Buffer.concat([Buffer.alloc(32 - key.length), key]).toString(
    "base64url",
  );
}

if (import.meta.url === pathToFileURL(process.argv[1]).href)
  console.log(newPushKey());

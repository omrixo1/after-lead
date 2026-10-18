-- OrderScanToken.rawToken is now stored encrypted at rest (AES-256-GCM via
-- APP_CREDENTIALS_ENCRYPTION_KEY / CredentialsCryptoService.encryptUtf8).
-- Lookup remains by tokenHash (SHA-256 of plaintext); ciphertext is only
-- decrypted in ScanTokenService.ensureForPrint.
--
-- Existing plaintext rows are encrypted by:
--   npx ts-node --compiler-options '{"module":"CommonJS"}' scripts/encrypt-order-scan-tokens.ts
-- or lazily on next print (ensureForPrint).
-- No schema change required (column remains TEXT).
SELECT 1;

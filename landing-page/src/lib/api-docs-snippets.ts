/** Code snippets for HMAC signing — must match backend connect-api guard. */

export const SIGN_SNIPPETS = {
  node: `const crypto = require('crypto')

function sha256Hex(raw) {
  return crypto.createHash('sha256').update(raw, 'utf8').digest('hex')
}

function signConnectRequest({ secret, apiKey, timestamp, method, path, body }) {
  const bodyRaw = typeof body === 'string' ? body : JSON.stringify(body)
  const payload = [
    String(timestamp),
    method.toUpperCase(),
    path.split('?')[0],
    sha256Hex(bodyRaw),
  ].join('\\n')
  const signature = crypto.createHmac('sha256', secret).update(payload, 'utf8').digest('hex')
  return {
    'Content-Type': 'application/json',
    'x-afterlead-api-key': apiKey,
    'x-afterlead-timestamp': String(timestamp),
    'x-afterlead-api-signature': signature,
  }
}`,

  python: `import hashlib
import hmac
import json
import time
import requests

def sha256_hex(raw: str) -> str:
    return hashlib.sha256(raw.encode('utf-8')).hexdigest()

def sign_headers(secret: str, api_key: str, method: str, path: str, body: dict) -> dict:
    timestamp = str(int(time.time()))
    body_raw = json.dumps(body, separators=(',', ':'), ensure_ascii=False)
    payload = '\\n'.join([
        timestamp,
        method.upper(),
        path.split('?')[0],
        sha256_hex(body_raw),
    ])
    signature = hmac.new(
        secret.encode('utf-8'),
        payload.encode('utf-8'),
        hashlib.sha256,
    ).hexdigest()
    return {
        'Content-Type': 'application/json',
        'x-afterlead-api-key': api_key,
        'x-afterlead-timestamp': timestamp,
        'x-afterlead-api-signature': signature,
    }

# Example
body = {"id": "order-1001", "lineItems": [{"name": "Item", "quantity": 1}]}
headers = sign_headers(SECRET, API_KEY, 'POST', '/connect/v1/orders', body)
requests.post(f'{BASE_URL}/connect/v1/orders', headers=headers, data=json.dumps(body))`,

  php: `<?php
function sha256_hex(string $raw): string {
    return hash('sha256', $raw);
}

function sign_connect_headers(
    string $secret,
    string $apiKey,
    string $method,
    string $path,
    string $bodyRaw
): array {
    $timestamp = (string) time();
    $pathOnly = explode('?', $path, 2)[0];
    $payload = implode("\\n", [
        $timestamp,
        strtoupper($method),
        $pathOnly,
        sha256_hex($bodyRaw),
    ]);
    $signature = hash_hmac('sha256', $payload, $secret);
    return [
        'Content-Type: application/json',
        'x-afterlead-api-key: ' . $apiKey,
        'x-afterlead-timestamp: ' . $timestamp,
        'x-afterlead-api-signature: ' . $signature,
    ];
}

$body = json_encode([
    'id' => 'order-1001',
    'lineItems' => [['name' => 'Item', 'quantity' => 1]],
], JSON_UNESCAPED_UNICODE);

$headers = sign_connect_headers($secret, $apiKey, 'POST', '/connect/v1/orders', $body);
// curl_setopt($ch, CURLOPT_HTTPHEADER, $headers);`,

  curl: `# Replace values — body must be byte-identical to what you hash
TIMESTAMP=$(date +%s)
METHOD=POST
PATH=/connect/v1/orders
BODY='{"id":"order-1001","lineItems":[{"name":"Item","quantity":1}]}'
BODY_HASH=$(printf '%s' "$BODY" | openssl dgst -sha256 -hex | awk '{print $2}')
PAYLOAD="\${TIMESTAMP}\\n\${METHOD}\\n\${PATH}\\n\${BODY_HASH}"
SIGNATURE=$(printf '%s' "$PAYLOAD" | openssl dgst -sha256 -hmac "$SECRET" -hex | awk '{print $2}')

curl -X POST "$BASE_URL/connect/v1/orders" \\
  -H "Content-Type: application/json" \\
  -H "x-afterlead-api-key: $API_KEY" \\
  -H "x-afterlead-timestamp: $TIMESTAMP" \\
  -H "x-afterlead-api-signature: $SIGNATURE" \\
  -d "$BODY"`,

  go: `package main

import (
    "crypto/hmac"
    "crypto/sha256"
    "encoding/hex"
    "fmt"
    "strings"
    "time"
)

func sha256Hex(raw string) string {
    sum := sha256.Sum256([]byte(raw))
    return hex.EncodeToString(sum[:])
}

func signHeaders(secret, apiKey, method, path, bodyRaw string) map[string]string {
    ts := fmt.Sprintf("%d", time.Now().Unix())
    pathOnly := strings.SplitN(path, "?", 2)[0]
    payload := strings.Join([]string{
        ts,
        strings.ToUpper(method),
        pathOnly,
        sha256Hex(bodyRaw),
    }, "\\n")
    mac := hmac.New(sha256.New, []byte(secret))
    mac.Write([]byte(payload))
    sig := hex.EncodeToString(mac.Sum(nil))
    return map[string]string{
        "Content-Type":            "application/json",
        "x-afterlead-api-key":     apiKey,
        "x-afterlead-timestamp":   ts,
        "x-afterlead-api-signature": sig,
    }
}`,

  ruby: `require 'openssl'
require 'json'
require 'net/http'

def sha256_hex(raw)
  OpenSSL::Digest::SHA256.hexdigest(raw)
end

def sign_headers(secret:, api_key:, method:, path:, body:)
  timestamp = Time.now.to_i.to_s
  path_only = path.split('?').first
  body_raw = body.is_a?(String) ? body : JSON.generate(body)
  payload = [timestamp, method.upcase, path_only, sha256_hex(body_raw)].join("\\n")
  signature = OpenSSL::HMAC.hexdigest('SHA256', secret, payload)
  {
    'Content-Type' => 'application/json',
    'x-afterlead-api-key' => api_key,
    'x-afterlead-timestamp' => timestamp,
    'x-afterlead-api-signature' => signature,
  }
end`,
} as const

export type SignSnippetLang = keyof typeof SIGN_SNIPPETS

export const SIGN_SNIPPET_LANGS: SignSnippetLang[] = [
  'node',
  'python',
  'php',
  'curl',
  'go',
  'ruby',
]

/** Format recommandé (proche Shipper / fulfillment TN). */
export const API_DOCS_ORDER_MINIMAL = `{
  "external_order_id": "order-1001",
  "address": {
    "name": "Client Test",
    "phone1": "+21612345678",
    "address1": "12 rue Example",
    "country": "TN"
  },
  "items": [
    { "id": "var-42", "quantity": 1 }
  ]
}`

export const API_DOCS_ORDER_FULL = `{
  "external_order_id": "order-1001",
  "external_order_url": "https://shop.example/orders/1001",
  "store_name": "Ma Boutique",
  "address": {
    "name": "Client Test",
    "phone1": "+21612345678",
    "phone2": "+21698765432",
    "address1": "12 rue Example",
    "address2": "Appartement 4",
    "division_1": "Tunis",
    "division_2": "La Marsa",
    "country": "TN"
  },
  "items": [
    {
      "id": "var-42",
      "quantity": 2,
      "total_price": 120.5
    }
  ],
  "shipping_total": 7,
  "is_cod": true,
  "auto_fulfill": false,
  "with_confirmation": true,
  "status": "CONFIRMED",
  "currency": "TND"
}`

/** Format historique AfterLead (toujours supporté). */
export const API_DOCS_ORDER_LEGACY = `{
  "id": "order-1001",
  "lineItems": [
    {
      "name": "Produit A",
      "quantity": 2,
      "sourceVariantId": "var-42",
      "sku": "SKU-A",
      "price": 60.25
    }
  ],
  "shippingAddress": {
    "name": "Client Test",
    "address1": "12 rue Example",
    "city": "Tunis",
    "country": "TN",
    "phone": "+21612345678"
  },
  "isCod": true
}`

export const API_DOCS_PRODUCTS_RESPONSE = `{
  "ok": true,
  "synced": 1,
  "created": 1,
  "updated": 0
}`

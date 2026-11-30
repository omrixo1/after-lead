// The Shipper fulfillment (3PL) code is kept behind FEATURE_SHIPPER_FULFILLMENT (off in prod): these specs cover it.
process.env.FEATURE_SHIPPER_FULFILLMENT = "true";

import { createHmac } from "crypto";

import { ShipperClient } from "./shipper-client";
import { matchDivision, resolveShipperAddress } from "./shipper-divisions";
import { mapShipperContactTask } from "./shipper-confirmation";
import {
  buildShipperOrderBody,
  frenchShipperError,
  shipperPhones,
  verifyShipperSignature,
} from "./shipper-payload";
import { ShipperService } from "./shipper.service";
import { mapShipperStatus, SHIPPER_STATUS_LABEL } from "./shipper-status";

const divisions = {
  level1: [{ id: 1, name: "Tunis", level: 1, parent_id: null }],
  level2: [
    { id: 2, name: "La Marsa", level: 2, parent_id: 1 },
    { id: 3, name: "Le Bardo", level: 2, parent_id: 1 },
  ],
};

function cryptoStub() {
  return {
    encryptUtf8: (value: string) => `enc:${value}`,
    decryptUtf8: (value: string) => value.replace(/^enc:/, ""),
    encryptJson: (value: Record<string, unknown>) =>
      `enc:${JSON.stringify(value)}`,
    decryptJson: (value: string) => JSON.parse(value.replace(/^enc:/, "")),
  };
}

function service(prisma: object) {
  return new ShipperService(
    prisma as never,
    cryptoStub() as never,
    { getBaseUrl: () => "https://api.example.test" } as never,
    {
      transition: jest.fn(async () => ({ appliedStatus: "AT_FULFILLMENT" })),
    } as never,
    { resolveStageId: jest.fn(async () => null) } as never,
    { applyChannelOnHandTarget: jest.fn(async () => undefined) } as never,
  );
}

describe("Shipper mapping", () => {
  it("nomme le statut envoyé au fulfillment", () => {
    expect(SHIPPER_STATUS_LABEL).toBe("Envoyée au fulfillment");
    expect(mapShipperStatus("shipment", "awaitingpackaging").status).toBe(
      "AT_FULFILLMENT",
    );
  });

  it("table brute → normalisée", () => {
    const shipment = [
      ["awaitingpackaging", "AT_FULFILLMENT"],
      ["at_carrier_origin_facility", "SHIPPED"],
      ["in_transit", "SHIPPED"],
      ["onitsway", "OUT_FOR_DELIVERY"],
      ["delivered", "DELIVERED"],
      ["returnedtosender", "RETURN_IN_TRANSIT"],
      ["canceled", "CANCELLED"],
    ] as const;
    for (const [raw, status] of shipment) {
      expect(mapShipperStatus("shipment", raw).status).toBe(status);
    }
    expect(mapShipperStatus("order", "Fulfilled").status).toBe("SHIPPED");
    expect(mapShipperStatus("order", "In Transit").status).toBe(
      "OUT_FOR_DELIVERY",
    );
    expect(mapShipperStatus("order", "Delivered").status).toBe("DELIVERED");
    expect(mapShipperStatus("order", "Paid").status).toBe("PAID");
    expect(mapShipperStatus("order", "Returned").status).toBe("RETURNED");
    expect(mapShipperStatus("order", "Canceled").status).toBe("CANCELLED");
    expect(mapShipperStatus("order", "Partial Delivery")).toEqual({
      status: null,
      partial: true,
      unknown: false,
    });
    expect(mapShipperStatus("order", "Partial Return").partial).toBe(true);
    expect(mapShipperStatus("shipment", "mystery").unknown).toBe(true);
    expect(mapShipperStatus("shipment", "failed_delivery")).toMatchObject({
      status: "DELIVERY_FAILED",
      reason: "failed_delivery",
    });
    expect(mapShipperStatus("shipment", "on_hold").status).toBe(
      "DELIVERY_FAILED",
    );
    expect(mapShipperStatus("order", "Delivery Failed").status).toBe(
      "DELIVERY_FAILED",
    );
  });
});

describe("Shipper divisions", () => {
  const level2ByParent = new Map([[1, divisions.level2]]);

  it("matche exact, normalisé et flou", () => {
    expect(matchDivision("Tunis", divisions.level1)?.confident).toBe(true);
    expect(matchDivision("la marsa", divisions.level2)?.division.name).toBe(
      "La Marsa",
    );
    expect(matchDivision("Le Bardo ", divisions.level2)?.confident).toBe(true);
    const fuzzy = resolveShipperAddress({
      governorate: "Tunis",
      city: "La Marssa",
      level1: divisions.level1,
      level2ByParent,
    });
    expect(fuzzy.division2).toBe("La Marsa");
    expect(fuzzy.needsDelegation).toBe(false);
  });

  it("maps our official délégation and gouvernorat names to Shipper spellings", () => {
    const level1 = [
      { id: 1, name: "Ariana", level: 1, parent_id: null },
      { id: 139, name: "La Manouba", level: 1, parent_id: null },
    ];
    const byParent = new Map([
      [1, [{ id: 2, name: "Ariana Ville", level: 2, parent_id: 1 }]],
      [139, [{ id: 3, name: "Tebourba", level: 2, parent_id: 139 }]],
    ]);
    const ariana = resolveShipperAddress({
      governorate: "Ariana",
      city: "Ariana Médina",
      level1,
      level2ByParent: byParent,
    });
    expect(ariana).toEqual({
      division1: "Ariana",
      division2: "Ariana Ville",
      needsDelegation: false,
    });
    const manouba = resolveShipperAddress({
      governorate: "Manouba",
      city: "Tebourba",
      level1,
      level2ByParent: byParent,
    });
    expect(manouba).toEqual({
      division1: "La Manouba",
      division2: "Tebourba",
      needsDelegation: false,
    });
  });

  it("signale une délégation non fiable", () => {
    const miss = resolveShipperAddress({
      governorate: "Tunis",
      city: "Completely Different Place",
      level1: divisions.level1,
      level2ByParent,
    });
    expect(miss.needsDelegation).toBe(true);
  });
});

describe("Shipper payload", () => {
  it("construit la commande et les erreurs FR", () => {
    const body = buildShipperOrderBody({
      name: "Ali",
      phone: "+21698123456",
      address1: "12 rue",
      division1: "Tunis",
      division2: "La Marsa",
      items: [{ id: "var-uuid", quantity: 2, total_price: 40 }],
      shippingTotal: 7,
      isCod: true,
      storeName: "Boutique",
      autoFulfill: true,
      externalOrderId: "AL-1",
      externalOrderUrl: "http://localhost:3003/app/orders/o1",
    });
    expect(body.address.phone1).toBe("98123456");
    expect(body.address.phone2).toBeUndefined();
    const withSecond = buildShipperOrderBody({
      name: "Ali",
      phone: "+21698123456",
      phone2: "22 111 222",
      address1: "12 rue",
      division1: "Tunis",
      division2: "La Marsa",
      items: [{ id: "var-uuid", quantity: 1, total_price: 10 }],
      shippingTotal: 0,
      isCod: true,
      storeName: "Boutique",
      autoFulfill: false,
      externalOrderId: "AL-2",
      externalOrderUrl: "http://localhost:3003/app/orders/o2",
    });
    expect(withSecond.address.phone1).toBe("98123456");
    expect(withSecond.address.phone2).toBe("22111222");
    expect(shipperPhones("98123456 / 22111222").phone2).toBe("22111222");
    expect(body.auto_fulfill).toBe(true);
    expect(withSecond.auto_fulfill).toBe(false);
    expect(body.with_confirmation).toBe(false);
    expect(body.external_order_id).toBe("AL-1");
    const withConfirm = buildShipperOrderBody({
      name: "Ali",
      phone: "98123456",
      address1: "12 rue",
      division1: "Tunis",
      division2: "La Marsa",
      items: [{ id: "var-uuid", quantity: 1, total_price: 10 }],
      shippingTotal: 0,
      isCod: true,
      storeName: "Boutique",
      autoFulfill: false,
      withConfirmation: true,
      externalOrderId: "AL-3",
      externalOrderUrl: "http://localhost:3003/app/orders/o3",
    });
    expect(withConfirm.with_confirmation).toBe(true);
    expect(withConfirm.auto_fulfill).toBe(false);
    expect(
      frenchShipperError(422, { error: "No shipments available to cancel" }),
    ).toBe("Déjà expédiée par Shipper, annulation impossible");
    expect(frenchShipperError(422, { error: "division invalid" })).toBe(
      "Délégation invalide",
    );
  });
});

describe("Shipper contact_task_status", () => {
  it("mappe les sorties de confirmation Shipper", () => {
    expect(mapShipperContactTask("confirmed")).toEqual({
      status: "CONFIRMED",
      reasonCode: "confirmedByShipper",
    });
    expect(mapShipperContactTask("cancelled")).toEqual({
      status: "CANCELLED",
      reasonCode: "cancelledByShipper",
    });
    expect(mapShipperContactTask("closed_unreachable")).toEqual({
      status: "UNREACHABLE",
      reasonCode: "unreachableByShipper",
    });
    expect(mapShipperContactTask("callback")).toEqual({
      status: "POSTPONED",
      reasonCode: "recallByShipper",
    });
    expect(mapShipperContactTask("called")).toEqual({
      status: null,
      reasonCode: null,
    });
    expect(mapShipperContactTask(null)).toEqual({
      status: null,
      reasonCode: null,
    });
  });
});

describe("Shipper client", () => {
  it("réessaie après 429", async () => {
    const sleeps: number[] = [];
    let calls = 0;
    const client = new ShipperClient(
      "key",
      async () => {
        calls += 1;
        if (calls === 1)
          return { status: 429, body: {}, headers: { "retry-after": "0" } };
        return {
          status: 200,
          body: { ok: true },
          headers: { "retry-after": "0" },
        };
      },
      async (ms) => {
        sleeps.push(ms);
      },
    );
    const res = await client.request("GET", "/products");
    expect(res.status).toBe(200);
    expect(calls).toBe(2);
    expect(sleeps.length).toBeGreaterThan(0);
  });
});

describe("Shipper service", () => {
  function basePrisma() {
    const account = {
      id: "acc",
      tenantId: "t1",
      provider: "shipper",
      status: "CONNECTED",
      credentialsEnc: "enc:secret-key",
      webhookSecretEnc: "enc:webhook-secret-webhook-secret-1234",
      warehouseId: "wh",
      orgName: "Tunisia",
      webhookRemoteIds: [4],
      autoSend: true,
      sendTrigger: "ON_CONFIRMATION",
      autoFulfill: true,
      storeName: null,
      serviceMode: "FULFILLMENT",
      confirmationBy: "AFTER_LEAD",
      deliveryProductExternalId: null,
      divisionsJson: divisions,
    };
    return {
      account,
      fulfillmentAccount: {
        upsert: jest.fn(async () => ({ ...account, warehouseId: null })),
        update: jest.fn(async () => account),
        findUniqueOrThrow: jest.fn(async () => account),
        findUnique: jest.fn(async () => account),
        findFirst: jest.fn(async () => account),
      },
      warehouse: {
        findFirst: jest.fn(async () => null),
        create: jest.fn(async () => ({ id: "wh" })),
        update: jest.fn(async () => ({ id: "wh", active: false })),
      },
      warehouseZone: {
        createMany: jest.fn(async () => ({ count: 1 })),
        findMany: jest.fn(async () => [{ id: "z-storage", type: "STORAGE" }]),
      },
      warehouseLocation: { createMany: jest.fn(async () => ({ count: 1 })) },
      variant: {
        findMany: jest.fn(async () => [{ id: "v1", sku: "SKU-1" }]),
        findFirst: jest.fn(async () => ({ requiresShipping: true })),
      },
      fulfillmentProductMapping: {
        upsert: jest.fn(async () => ({})),
        updateMany: jest.fn(async () => ({ count: 0 })),
        count: jest.fn(async () => 0),
        findMany: jest.fn(async () => [{ variantId: "v1", availableQty: 3 }]),
        findFirst: jest.fn(async () => ({ externalVariantId: "var-uuid" })),
      },
      order: {
        findFirst: jest.fn(),
        findMany: jest.fn(async () => []),
        updateMany: jest.fn(async () => ({ count: 1 })),
        update: jest.fn(async () => ({})),
        findUnique: jest.fn(),
      },
      orderStatusHistory: { create: jest.fn(async () => ({})) },
      carrierAccount: {
        findFirst: jest.fn(async () => null),
        count: jest.fn(async () => 0),
        create: jest.fn(async () => ({ id: "ca1" })),
        update: jest.fn(async () => ({})),
        updateMany: jest.fn(async () => ({ count: 0 })),
      },
      fulfillmentWebhookReceipt: {
        create: jest.fn(async () => ({ id: "r1" })),
        findMany: jest.fn(async () => []),
        update: jest.fn(async () => ({})),
      },
      shipmentEvent: { create: jest.fn(async () => ({})) },
      tenant: { findUnique: jest.fn(async () => ({ name: "Boutique Ali" })) },
      user: { findMany: jest.fn(async () => [{ id: "admin" }]) },
      inAppNotification: { createMany: jest.fn(async () => ({ count: 1 })) },
    };
  }

  function router(handlers: Record<string, { status: number; body: unknown }>) {
    const seen: Array<{ method: string; url: string; body?: string }> = [];
    const fetchImpl = async (input: {
      method: string;
      url: string;
      body?: string;
    }) => {
      seen.push(input);
      const path = input.url.replace(
        "https://server.shipper.network/api/v1",
        "",
      );
      const hit = handlers[`${input.method} ${path}`];
      return { status: hit?.status ?? 200, body: hit?.body ?? {}, headers: {} };
    };
    return { fetchImpl, seen };
  }

  it("valide la clé et connecte", async () => {
    const prisma = basePrisma();
    const { fetchImpl, seen } = router({
      "GET /countries": {
        status: 200,
        body: [{ code: "TN", name: "Tunisia" }],
      },
      "POST /webhooks": { status: 201, body: { id: 9 } },
      "GET /countries/TN/divisions?level=1": {
        status: 200,
        body: { divisions: divisions.level1 },
      },
      "GET /countries/TN/divisions?level=2&parent_id=1": {
        status: 200,
        body: { divisions: divisions.level2 },
      },
      "GET /products?per_page=100&page=1": {
        status: 200,
        body: {
          data: [
            {
              uuid: "p1",
              name: "Sac",
              sku: "SKU-1",
              available_qte: 3,
              variants: [],
            },
          ],
          pagination: { last_page: 1 },
        },
      },
    });
    const svc = service(prisma);
    await expect(
      svc.testKey("bad", async () => ({ status: 401, body: {}, headers: {} })),
    ).rejects.toThrow("Clé API Shipper refusée");
    const connected = await svc.connect({
      tenantId: "t1",
      apiKey: "secret-key",
      fetchImpl,
    });
    expect(connected.warehouseId).toBe("wh");
    expect(prisma.warehouse.create).toHaveBeenCalled();
    expect(prisma.warehouseZone.createMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: [expect.objectContaining({ warehouseId: "wh", type: "STORAGE" })],
      }),
    );
    expect(prisma.warehouseLocation.createMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: [
          expect.objectContaining({
            code: "STOCK-GENERAL",
            zoneId: "z-storage",
          }),
        ],
      }),
    );
    expect(prisma.fulfillmentProductMapping.upsert).toHaveBeenCalled();
    expect(
      seen.some(
        (row) => row.method === "POST" && row.url.endsWith("/webhooks"),
      ),
    ).toBe(true);
  });

  it("resolveDeliveryProduct lit le catalogue LIVE (GET /products paginé), pas search", async () => {
    const prisma = basePrisma();
    const { fetchImpl, seen } = router({
      "GET /products?per_page=100&page=1": {
        status: 200,
        body: {
          data: [{ uuid: "other", name: "Autre", sku: "X", variants: [] }],
          pagination: { last_page: 2 },
        },
      },
      "GET /products?per_page=100&page=2": {
        status: 200,
        body: {
          data: [
            {
              uuid: "prod-al",
              name: "Colis After Lead",
              sku: "AL-PARCEL",
              variants: [{ uuid: "var-al", name: "Default", sku: "AL-PARCEL" }],
            },
          ],
          pagination: { last_page: 2 },
        },
      },
    });
    const svc = service(prisma);
    const id = await svc.resolveDeliveryProduct("acc", fetchImpl);
    expect(id).toBe("var-al");
    expect(seen.some((r) => r.url.includes("search="))).toBe(false);
    expect(
      seen.filter((r) => r.url.includes("/products?per_page=100")).length,
    ).toBe(2);
  });

  it("assertDeliveryProductUuid refuse un UUID inconnu", async () => {
    const prisma = basePrisma();
    const { fetchImpl } = router({
      "GET /products/bad-id": { status: 404, body: { message: "Not found" } },
    });
    const svc = service(prisma);
    await expect(
      svc.assertDeliveryProductUuid("acc", "bad-id", fetchImpl),
    ).rejects.toThrow();
  });

  it("assertDeliveryProductUuid accepte un UUID existant", async () => {
    const prisma = basePrisma();
    const { fetchImpl } = router({
      "GET /products/good-id": {
        status: 200,
        body: { uuid: "good-id", name: "Colis After Lead" },
      },
    });
    const svc = service(prisma);
    await expect(
      svc.assertDeliveryProductUuid("acc", "good-id", fetchImpl),
    ).resolves.toBe("good-id");
  });

  describe("connect as a carrier (« Livraison uniquement », 3PL flag off)", () => {
    const catalog = (rows: unknown[]) => ({
      "GET /countries": {
        status: 200,
        body: [{ code: "TN", name: "Tunisia" }],
      },
      "POST /webhooks": { status: 201, body: { id: 9 } },
      "GET /countries/TN/divisions?level=1": {
        status: 200,
        body: { divisions: divisions.level1 },
      },
      "GET /countries/TN/divisions?level=2&parent_id=1": {
        status: 200,
        body: { divisions: divisions.level2 },
      },
      "GET /products?per_page=100&page=1": {
        status: 200,
        body: { data: rows, pagination: { last_page: 1 } },
      },
    });
    let prev: string | undefined;
    beforeEach(() => {
      prev = process.env.FEATURE_SHIPPER_FULFILLMENT;
      process.env.FEATURE_SHIPPER_FULFILLMENT = "false";
    });
    afterEach(() => {
      process.env.FEATURE_SHIPPER_FULFILLMENT = prev;
    });

    function freshPrisma() {
      const prisma = basePrisma();
      prisma.fulfillmentAccount.findUnique = jest.fn(async () => null) as never;
      return prisma;
    }

    it("creates the CarrierAccount « shipper », links the products by SKU, no warehouse, no stock sync", async () => {
      const prisma = freshPrisma();
      const { fetchImpl } = router(
        catalog([
          {
            uuid: "prod-al",
            name: "Colis After Lead",
            sku: "AL-PARCEL",
            variants: [{ uuid: "var-al", sku: "AL-PARCEL" }],
          },
        ]),
      );
      const res = await service(prisma).connect({
        tenantId: "t1",
        apiKey: "secret-key",
        fetchImpl,
      });
      expect(res).toMatchObject({
        serviceMode: "DELIVERY_ONLY",
        warehouseId: null,
        carrierAccountId: "ca1",
      });
      // Real products (default): « Colis After Lead » is not looked for; the catalog is read to link by SKU.
      expect(res.deliveryProduct).toEqual({ status: "unchecked", id: null });
      expect(prisma.fulfillmentAccount.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          create: expect.objectContaining({
            serviceMode: "DELIVERY_ONLY",
            autoFulfill: false,
          }),
        }),
      );
      expect(prisma.warehouse.create).not.toHaveBeenCalled();
      expect(prisma.fulfillmentProductMapping.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          create: expect.objectContaining({ externalVariantId: "var-al", externalSku: "AL-PARCEL" }),
        }),
      );
      expect(prisma.carrierAccount.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            tenantId: "t1",
            carrierKey: "shipper",
            active: true,
          }),
        }),
      );
    });

    it("generic parcel on: connects but reports « missing » when « Colis After Lead » (AL-PARCEL) is not in the catalog", async () => {
      const prisma = freshPrisma();
      prisma.fulfillmentAccount.upsert = jest.fn(async () => ({
        ...prisma.account,
        warehouseId: null,
        genericParcel: true,
      })) as never;
      const { fetchImpl } = router(
        catalog([{ uuid: "other", name: "Autre", sku: "X", variants: [] }]),
      );
      const res = await service(prisma).connect({
        tenantId: "t1",
        apiKey: "secret-key",
        fetchImpl,
      });
      expect(res.deliveryProduct).toEqual({ status: "missing", id: null });
      expect(res.carrierAccountId).toBe("ca1");
    });

    it("ignores a FULFILLMENT request while the 3PL flag is off", async () => {
      const prisma = freshPrisma();
      const { fetchImpl } = router(catalog([]));
      const res = await service(prisma).connect({
        tenantId: "t1",
        apiKey: "secret-key",
        fetchImpl,
        serviceMode: "FULFILLMENT" as never,
      });
      expect(res.serviceMode).toBe("DELIVERY_ONLY");
      expect(prisma.warehouse.create).not.toHaveBeenCalled();
    });

    it("does not mirror Shipper stock for a delivery-only account", async () => {
      const prisma = basePrisma();
      prisma.fulfillmentAccount.findUniqueOrThrow = jest.fn(async () => ({
        ...prisma.account,
        serviceMode: "DELIVERY_ONLY",
      })) as never;
      await service(prisma).syncStock("acc");
      expect(prisma.fulfillmentProductMapping.findMany).not.toHaveBeenCalled();
    });

    it("disconnect deactivates the Shipper CarrierAccount and clears it as default", async () => {
      const prisma = basePrisma() as ReturnType<typeof basePrisma> &
        Record<string, unknown>;
      (prisma.carrierAccount as Record<string, unknown>).findMany = jest.fn(
        async () => [{ id: "ca1" }],
      );
      prisma.tenantShippingSettings = {
        updateMany: jest.fn(async () => ({ count: 1 })),
      };
      const { fetchImpl } = router({});
      await service(prisma).disconnect("t1", fetchImpl);
      expect(prisma.carrierAccount.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({ data: { active: false, isDefault: false } }),
      );
      expect(
        (prisma.tenantShippingSettings as { updateMany: jest.Mock }).updateMany,
      ).toHaveBeenCalledWith(
        expect.objectContaining({ data: { defaultCarrierAccountId: null } }),
      );
    });
  });

  it("refuses fulfillment (3PL) sends and the FULFILLMENT mode while the feature flag is off", async () => {
    const prev = process.env.FEATURE_SHIPPER_FULFILLMENT;
    process.env.FEATURE_SHIPPER_FULFILLMENT = "false";
    try {
      const svc = service(basePrisma());
      await expect(
        svc.sendOrders({ tenantId: "t1", orderIds: ["o1"] }),
      ).rejects.toThrow(/désactivé/);
      await expect(
        svc.updateSettings("t1", { serviceMode: "FULFILLMENT" } as never),
      ).rejects.toThrow(/désactivé/);
    } finally {
      process.env.FEATURE_SHIPPER_FULFILLMENT = prev;
    }
  });

  it("n’envoie pas deux fois et garde le 422 en confirmées", async () => {
    const prisma = basePrisma();
    const order = {
      id: "o1",
      tenantId: "t1",
      status: "CONFIRMED",
      fulfillmentExternalId: null as string | null,
      fulfillmentError: null,
      fulfillmentDivision2: "La Marsa",
      shippingGov: "Tunis",
      shippingCity: "La Marsa",
      customerName: "Ali",
      customerPhone: "98123456",
      shippingAddress: "12 rue",
      shippingFee: 7,
      isCod: true,
      externalNumber: "AL-1",
      lines: [
        { variantId: "v1", quantity: 1, unitPrice: 20, lineType: "PRODUCT" },
      ],
    };
    prisma.order.findFirst.mockResolvedValue(order);
    const { fetchImpl, seen } = router({
      "POST /orders": { status: 201, body: { id: 55 } },
    });
    const svc = service(prisma);
    const first = await svc.sendOrders({
      tenantId: "t1",
      orderIds: ["o1"],
      fetchImpl,
    });
    expect(first.results[0]).toMatchObject({ ok: true, shipperOrderId: "55" });
    const posted = seen.find((row) => row.url.endsWith("/orders"));
    const payload = JSON.parse(posted?.body ?? "{}");
    expect(payload.items[0].id).toBe("var-uuid");
    expect(payload.auto_fulfill).toBe(true);
    expect(payload.store_name).toBe("Boutique Ali");
    expect(payload.external_order_id).toBe("AL-1");

    prisma.order.findFirst.mockResolvedValue({
      ...order,
      fulfillmentExternalId: "55",
    });
    const again = await svc.sendOrders({
      tenantId: "t1",
      orderIds: ["o1"],
      fetchImpl,
    });
    expect(again.results[0].ok).toBe(true);
    expect(
      seen.filter(
        (row) => row.method === "POST" && row.url.endsWith("/orders"),
      ),
    ).toHaveLength(1);

    prisma.order.findFirst.mockResolvedValue(order);
    const blocked = router({
      "POST /orders": { status: 422, body: { error: "division_2 is invalid" } },
    });
    const failed = await svc.sendOrders({
      tenantId: "t1",
      orderIds: ["o1"],
      fetchImpl: blocked.fetchImpl,
    });
    expect(failed.results[0].ok).toBe(false);
    expect(failed.results[0].error).toBe("Délégation invalide");
  });

  it("annule avant expédition et refuse après", async () => {
    const prisma = basePrisma();
    prisma.order.findFirst.mockResolvedValue({
      id: "o1",
      fulfillmentExternalId: "55",
      tenantId: "t1",
    });
    const svc = service(prisma);
    await svc.cancel({
      tenantId: "t1",
      orderId: "o1",
      fetchImpl: async () => ({ status: 200, body: {}, headers: {} }),
    });
    await expect(
      svc.cancel({
        tenantId: "t1",
        orderId: "o1",
        fetchImpl: async () => ({
          status: 422,
          body: { error: "No shipments available to cancel" },
          headers: {},
        }),
      }),
    ).rejects.toThrow("Déjà expédiée par Shipper, annulation impossible");
  });

  it("vérifie la signature et déduplique le webhook", async () => {
    const prisma = basePrisma();
    const svc = service(prisma);
    const raw = Buffer.from(
      JSON.stringify({
        event: "shipment.status_changed",
        timestamp: "t",
        data: { order_id: 55, status: "delivered" },
      }),
    );
    const secret = "webhook-secret-webhook-secret-1234";
    const sig = createHmac("sha256", secret).update(raw).digest("hex");
    await expect(svc.ingestWebhook("acc", raw, "bad")).resolves.toEqual({
      accepted: false,
    });
    await expect(svc.ingestWebhook("acc", raw, sig)).resolves.toEqual({
      accepted: true,
      duplicate: false,
    });
    prisma.fulfillmentWebhookReceipt.create.mockRejectedValueOnce(
      new Error("unique"),
    );
    await expect(svc.ingestWebhook("acc", raw, sig)).resolves.toEqual({
      accepted: true,
      duplicate: true,
    });
    expect(verifyShipperSignature(secret, raw, sig)).toBe(true);
  });

  it("réenregistre un webhook inactif", async () => {
    const prisma = basePrisma();
    const svc = service(prisma);
    await svc.ensureWebhooksActive("acc", async (input) => {
      if (input.method === "GET") {
        return {
          status: 200,
          body: [
            {
              id: 4,
              status: "disabled",
              url: "https://api.example.test/webhooks/fulfillment/shipper/acc",
            },
          ],
          headers: {},
        };
      }
      if (input.method === "DELETE")
        return { status: 200, body: {}, headers: {} };
      return { status: 201, body: { id: 10 }, headers: {} };
    });
    expect(prisma.inAppNotification.createMany).toHaveBeenCalled();
    expect(prisma.fulfillmentAccount.update).toHaveBeenCalled();
  });
});

describe("Shipper applyPayload → correspondance des étapes", () => {
  it("transmet l’étape configurée du compte à la transition", async () => {
    const transition = jest.fn(async () => ({
      appliedStatus: "DELIVERY_FAILED",
    }));
    const resolveStageId = jest.fn(async () => "stage-reprogrammer");
    const prisma = {
      fulfillmentAccount: {
        findUniqueOrThrow: async () => ({ id: "acc", tenantId: "t1" }),
      },
      order: {
        findFirst: async () => ({
          id: "o1",
          tenantId: "t1",
          status: "OUT_FOR_DELIVERY",
        }),
        update: async () => ({}),
      },
      shipmentEvent: { create: async () => ({}) },
    };
    const svc = new ShipperService(
      prisma as never,
      cryptoStub() as never,
      { getBaseUrl: () => "https://api.example.test" } as never,
      { transition } as never,
      { resolveStageId } as never,
      { applyChannelOnHandTarget: jest.fn(async () => undefined) } as never,
    );
    await svc.applyPayload("acc", {
      event: "shipment.status_changed",
      data: { order_id: 42, status: "on_hold" },
    });
    // Statut global via la table fixe (on_hold → DELIVERY_FAILED), étape via le mapping.
    expect(resolveStageId).toHaveBeenCalledWith(
      "t1",
      "acc",
      "DELIVERY_FAILED",
      "on_hold",
    );
    expect(transition).toHaveBeenCalledWith(
      "o1",
      "DELIVERY_FAILED",
      expect.objectContaining({
        targetStageId: "stage-reprogrammer",
        source: "shipping",
      }),
    );
  });
});

describe("Shipper envoi — produits non physiques exclus", () => {
  function sendSvc(lines: unknown[], captured: { body?: unknown }) {
    const prisma = {
      order: {
        findFirst: async () => ({
          id: "o1",
          tenantId: "t1",
          status: "CONFIRMED",
          tags: [],
          total: 60,
          fulfillmentExternalId: null,
          shippingGov: "Tunis",
          shippingCity: "La Marsa",
          fulfillmentDivision2: null,
          customerName: "Ali",
          customerPhone: "+21698123456",
          customerPhone2: null,
          shippingAddress: "1 rue",
          shippingFee: 7,
          isCod: true,
          externalNumber: "AL-9",
          lines,
        }),
        findUnique: async () => null,
        updateMany: async () => ({ count: 1 }),
        update: async () => ({}),
      },
      orderStatusHistory: { create: async () => ({}) },
      variant: {
        findFirst: async (args: { where: { id: string } }) => ({
          requiresShipping: args.where.id !== "v-gift",
        }),
      },
      fulfillmentProductMapping: {
        findFirst: async () => ({ externalVariantId: "ext-phys" }),
      },
    };
    const svc = new ShipperService(
      prisma as never,
      cryptoStub() as never,
      { getBaseUrl: () => "https://api.example.test" } as never,
      {
        transition: jest.fn(async () => ({ appliedStatus: "AT_FULFILLMENT" })),
      } as never,
      { resolveStageId: jest.fn(async () => null) } as never,
      { applyChannelOnHandTarget: jest.fn(async () => undefined) } as never,
    );
    const client = {
      request: async (_m: string, _p: string, body?: unknown) => {
        captured.body = body;
        return { status: 200, body: { id: 99 }, headers: {} };
      },
    };
    return { svc, client };
  }

  it("n’envoie que les articles physiques à Shipper", async () => {
    const captured: { body?: unknown } = {};
    const { svc, client } = sendSvc(
      [
        {
          title: "Gift Card",
          quantity: 1,
          unitPrice: 50,
          variantId: "v-gift",
          requiresShipping: false,
        },
        {
          title: "T-shirt",
          quantity: 2,
          unitPrice: 30,
          variantId: "v-phys",
          requiresShipping: true,
        },
      ],
      captured,
    );
    const res = await (
      svc as unknown as { sendOne: (a: unknown) => Promise<{ ok: boolean }> }
    ).sendOne({
      account: {
        id: "acc",
        tenantId: "t1",
        warehouseId: null,
        autoFulfill: true,
        serviceMode: "FULFILLMENT",
        deliveryProductExternalId: null,
      },
      orderId: "o1",
      client,
      level1: [{ id: 1, name: "Tunis", level: 1, parent_id: null }],
      level2ByParent: new Map([
        [1, [{ id: 2, name: "La Marsa", level: 2, parent_id: 1 }]],
      ]),
      storeName: "Shop",
    });
    expect(res.ok).toBe(true);
    const body = captured.body as { items: unknown[] };
    expect(body.items).toHaveLength(1);
  });

  it("commande 100 % carte cadeau : rien à expédier", async () => {
    const captured: { body?: unknown } = {};
    const { svc, client } = sendSvc(
      [
        {
          title: "Gift Card",
          quantity: 1,
          unitPrice: 50,
          variantId: "v-gift",
          requiresShipping: false,
        },
      ],
      captured,
    );
    const res = await (
      svc as unknown as {
        sendOne: (a: unknown) => Promise<{ ok: boolean; error?: string }>;
      }
    ).sendOne({
      account: {
        id: "acc",
        tenantId: "t1",
        warehouseId: null,
        autoFulfill: true,
        serviceMode: "FULFILLMENT",
        deliveryProductExternalId: null,
      },
      orderId: "o1",
      client,
      level1: [{ id: 1, name: "Tunis", level: 1, parent_id: null }],
      level2ByParent: new Map([
        [1, [{ id: 2, name: "La Marsa", level: 2, parent_id: 1 }]],
      ]),
      storeName: "Shop",
    });
    expect(res.ok).toBe(false);
    expect(res.error).toBe("Aucun article physique à expédier");
    expect(captured.body).toBeUndefined();
  });
});

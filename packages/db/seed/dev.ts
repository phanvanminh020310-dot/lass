import {
  companies,
  inTenantTransaction,
  items,
  seedStandardCoa,
  sites,
  tenants,
  users,
  warehouses,
  type LassDatabase,
} from "../src/index.js";

export const DEV_SEED_IDS = {
  tenantId: "00000000-0000-4000-8000-000000000001",
  companies: {
    hq: "00000000-0000-4000-8000-000000000101",
    tech: "00000000-0000-4000-8000-000000000102",
  },
  sites: {
    hanoi: "00000000-0000-4000-8000-000000000201",
    hcm: "00000000-0000-4000-8000-000000000202",
    danang: "00000000-0000-4000-8000-000000000203",
  },
} as const;

export interface SeedDevResult {
  readonly tenantCount: number;
  readonly companyCount: number;
  readonly siteCount: number;
  readonly userCount: number;
}

const DEV_COMPANIES = [
  {
    id: DEV_SEED_IDS.companies.hq,
    tenantId: DEV_SEED_IDS.tenantId,
    code: "LVN",
    name: "Công ty Cổ phần Lass Việt Nam",
    abbr: "LVN",
    defaultCurrency: "VND",
  },
  {
    id: DEV_SEED_IDS.companies.tech,
    tenantId: DEV_SEED_IDS.tenantId,
    code: "LTC",
    name: "Công ty TNHH Công nghệ Lass",
    abbr: "LTC",
    defaultCurrency: "VND",
  },
] as const;

const DEV_SITES = [
  {
    id: DEV_SEED_IDS.sites.hanoi,
    tenantId: DEV_SEED_IDS.tenantId,
    companyId: DEV_SEED_IDS.companies.hq,
    code: "SITE-HN",
    name: "Chi nhánh Hà Nội",
  },
  {
    id: DEV_SEED_IDS.sites.hcm,
    tenantId: DEV_SEED_IDS.tenantId,
    companyId: DEV_SEED_IDS.companies.hq,
    code: "SITE-HCM",
    name: "Chi nhánh TP. Hồ Chí Minh",
  },
  {
    id: DEV_SEED_IDS.sites.danang,
    tenantId: DEV_SEED_IDS.tenantId,
    companyId: DEV_SEED_IDS.companies.tech,
    code: "SITE-DN",
    name: "Chi nhánh Đà Nẵng",
  },
] as const;

const DEV_USERS = [
  {
    tenantId: DEV_SEED_IDS.tenantId,
    email: "admin@lass.local",
    fullName: "Nguyễn Quản Trị",
    role: "System Manager",
    defaultCompanyId: DEV_SEED_IDS.companies.hq,
    defaultSiteId: DEV_SEED_IDS.sites.hanoi,
  },
  {
    tenantId: DEV_SEED_IDS.tenantId,
    email: "ketoan@lass.local",
    fullName: "Trần Kế Toán",
    role: "Accounts Manager",
    defaultCompanyId: DEV_SEED_IDS.companies.hq,
    defaultSiteId: DEV_SEED_IDS.sites.hanoi,
  },
  {
    tenantId: DEV_SEED_IDS.tenantId,
    email: "kho@lass.local",
    fullName: "Lê Thủ Kho",
    role: "Stock Manager",
    defaultCompanyId: DEV_SEED_IDS.companies.hq,
    defaultSiteId: DEV_SEED_IDS.sites.hcm,
  },
  {
    tenantId: DEV_SEED_IDS.tenantId,
    email: "kinhdoanh@lass.local",
    fullName: "Phạm Kinh Doanh",
    role: "Sales User",
    defaultCompanyId: DEV_SEED_IDS.companies.hq,
    defaultSiteId: DEV_SEED_IDS.sites.hcm,
  },
  {
    tenantId: DEV_SEED_IDS.tenantId,
    email: "taisan@lass.local",
    fullName: "Hoàng Tài Sản",
    role: "Asset Manager",
    defaultCompanyId: DEV_SEED_IDS.companies.tech,
    defaultSiteId: DEV_SEED_IDS.sites.danang,
  },
] as const;

export async function seedDev(db: LassDatabase): Promise<SeedDevResult> {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Cấm chạy seed dữ liệu dev trong môi trường production (AGENTS.md P6).");
  }

  return inTenantTransaction(db, DEV_SEED_IDS.tenantId, async (tx) => {
    await tx
      .insert(tenants)
      .values({
        id: DEV_SEED_IDS.tenantId,
        slug: "lass-demo",
        name: "Tập đoàn Lass Demo",
      })
      .onConflictDoUpdate({
        target: tenants.id,
        set: { name: "Tập đoàn Lass Demo", slug: "lass-demo" },
      });

    for (const company of DEV_COMPANIES) {
      await tx
        .insert(companies)
        .values(company)
        .onConflictDoUpdate({
          target: [companies.tenantId, companies.code],
          set: {
            name: company.name,
            abbr: company.abbr,
            defaultCurrency: company.defaultCurrency,
          },
        });
      await seedStandardCoa(tx, DEV_SEED_IDS.tenantId, company.id, company.defaultCurrency);
    }

    await tx
      .insert(warehouses)
      .values([
        {
          tenantId: DEV_SEED_IDS.tenantId,
          companyId: DEV_SEED_IDS.companies.hq,
          code: "WH-MAIN",
          name: "Kho trung tâm Hà Nội",
          path: "WH_MAIN",
        },
        {
          tenantId: DEV_SEED_IDS.tenantId,
          companyId: DEV_SEED_IDS.companies.hq,
          code: "WH-HCM",
          name: "Kho TP. Hồ Chí Minh",
          path: "WH_HCM",
        },
      ])
      .onConflictDoNothing();

    await tx
      .insert(items)
      .values({
        tenantId: DEV_SEED_IDS.tenantId,
        itemCode: "SKU-THEP-01",
        itemName: "Thép cuộn cán nóng",
        stockUom: "PCS",
        valuationMethod: "MOVING_AVERAGE",
        standardRate: "100.0000",
        reorderLevel: "10.0000",
        reorderQty: "50.0000",
      })
      .onConflictDoNothing();

    for (const site of DEV_SITES) {
      await tx
        .insert(sites)
        .values(site)
        .onConflictDoUpdate({
          target: [sites.tenantId, sites.code],
          set: {
            name: site.name,
            companyId: site.companyId,
          },
        });
    }

    for (const user of DEV_USERS) {
      await tx
        .insert(users)
        .values(user)
        .onConflictDoUpdate({
          target: [users.tenantId, users.email],
          set: {
            fullName: user.fullName,
            role: user.role,
            defaultCompanyId: user.defaultCompanyId,
            defaultSiteId: user.defaultSiteId,
            isActive: true,
          },
        });
    }

    return {
      tenantCount: 1,
      companyCount: DEV_COMPANIES.length,
      siteCount: DEV_SITES.length,
      userCount: DEV_USERS.length,
    };
  });
}

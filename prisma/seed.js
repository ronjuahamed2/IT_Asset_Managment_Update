// prisma/seed.js
// Default seed script for Microsoft SQL Server (MS SQL) Hosting
const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();

const DEFAULT_SISTER_CONCERNS = [
  { id: "sc_1", name: "Mainetti Bangladesh Ltd.", code: "MBD", location: "Dhaka HQ", industry: "Garment Accessories", isDefault: true },
  { id: "sc_2", name: "Mainetti Packaging & Retail Solutions", code: "MPL", location: "Gazipur Unit", industry: "Packaging & Boxes" },
  { id: "sc_3", name: "Mainetti Care & Logistics", code: "MCL", location: "Chittagong Hub", industry: "Supply Chain & Logistics" },
];

const DEFAULT_CATEGORIES = [
  { id: "cat_1", name: "Laptop", code: "LPT", description: "Portable laptops & business notebooks" },
  { id: "cat_2", name: "Desktop", code: "DSK", description: "Workstations & desktop computers" },
  { id: "cat_3", name: "Monitor", code: "MON", description: "Displays & external monitors" },
  { id: "cat_4", name: "Mobile", code: "MOB", description: "Company cellphones & smartphones" },
  { id: "cat_5", name: "Tablet", code: "TAB", description: "iPads & Android tablets" },
  { id: "cat_6", name: "Printer", code: "PRT", description: "Office & label printers" },
  { id: "cat_7", name: "Scanner", code: "SCN", description: "Barcode & document scanners" },
  { id: "cat_8", name: "Server", code: "SRV", description: "Rack servers & storage nodes" },
  { id: "cat_9", name: "Network Equipment", code: "NET", description: "Routers, switches & access points" },
  { id: "cat_10", name: "Peripheral", code: "PER", description: "Keyboards, mice & headsets" },
  { id: "cat_11", name: "Other", code: "OTH", description: "Miscellaneous IT hardware" },
];

async function main() {
  console.log("Seeding default Mainetti IT Operations data into MS SQL Server...");

  // 1. Seed Sister Concerns
  for (const c of DEFAULT_SISTER_CONCERNS) {
    await prisma.sisterConcern.upsert({
      where: { name: c.name },
      update: {},
      create: {
        name: c.name,
        code: c.code,
        location: c.location,
        industry: c.industry,
        isDefault: Boolean(c.isDefault),
      },
    });
  }

  // 2. Seed Default Categories
  for (const cat of DEFAULT_CATEGORIES) {
    await prisma.category.upsert({
      where: { name: cat.name },
      update: {},
      create: {
        name: cat.name,
        code: cat.code,
        description: cat.description,
      },
    });
  }

  // 3. Seed Default Departments
  const departments = [
    { name: "Information Technology (IT)", code: "IT", head: "Ronju Ahamed" },
    { name: "Human Resources (HR)", code: "HR", head: "HR Manager" },
    { name: "Finance & Accounts", code: "FIN", head: "Chief Financial Officer" },
    { name: "Production & Operations", code: "OPS", head: "Operations Director" },
    { id: "Supply Chain & Logistics", name: "Supply Chain & Logistics", code: "SCM", head: "Supply Chain Lead" },
    { name: "Quality Assurance (QA)", code: "QA", head: "QA Lead" },
    { name: "Administration & Facilities", code: "ADM", head: "Admin Officer" },
  ];

  for (const dept of departments) {
    await prisma.department.upsert({
      where: { name: dept.name },
      update: {},
      create: {
        name: dept.name,
        code: dept.code,
        head: dept.head,
      },
    });
  }

  // 4. Seed Default Locations
  const locations = [
    { name: "Mainetti Dhaka HQ", code: "DHQ", city: "Dhaka", country: "Bangladesh" },
    { name: "Gazipur Factory Unit", code: "GZP", city: "Gazipur", country: "Bangladesh" },
    { name: "Chittagong Hub", code: "CTG", city: "Chittagong", country: "Bangladesh" },
  ];

  for (const loc of locations) {
    await prisma.location.upsert({
      where: { name: loc.name },
      update: {},
      create: loc,
    });
  }

  // 5. Seed Default Super Administrator Account (matches AuthContext default admin_super)
  await prisma.user.upsert({
    where: { email: "ronjuahamed24@gmail.com" },
    update: {},
    create: {
      id: "admin_super",
      name: "Ronju Ahamed",
      username: "admin",
      email: "ronjuahamed24@gmail.com",
      password: "admin123456",
      role: "Admin",
      status: "Active",
      twoFactorEnabled: false,
      permissions: JSON.stringify([
        "Manage Assets",
        "Manage Software",
        "Manage Employees",
        "View Reports",
        "Manage Users",
        "System Settings",
      ]),
    },
  });

  // 6. Seed Global System Settings
  await prisma.systemSettings.upsert({
    where: { id: "default" },
    update: {},
    create: {
      id: "default",
      companyName: "Mainetti IT",
      portalSubtitle: "IT Portal",
      divisionName: "Enterprise Technology & Infrastructure",
      sidebarTheme: "slate",
      currency: "BDT",
      dateFormat: "MM/DD/YYYY",
      timezone: "UTC",
      emailNotifications: true,
      lowStockAlerts: true,
      maintenanceMode: false,
      autoBackup: true,
      sisterConcernsJson: JSON.stringify(DEFAULT_SISTER_CONCERNS),
      categoriesJson: JSON.stringify(DEFAULT_CATEGORIES),
    },
  });

  console.log("MS SQL seed completed! Default Admin -> Username: admin | Password: admin123456");
}

main()
  .catch((e) => {
    console.error("Seed error:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

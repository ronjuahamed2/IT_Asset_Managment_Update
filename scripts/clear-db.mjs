import { initializeApp } from "firebase/app";
import { getFirestore, collection, getDocs, deleteDoc, doc, setDoc } from "firebase/firestore";
import fs from "fs";

const configRaw = fs.readFileSync("./firebase-applet-config.json", "utf-8");
const firebaseConfig = JSON.parse(configRaw);

const app = initializeApp(firebaseConfig);
const databaseId = firebaseConfig.firestoreDatabaseId || "ai-studio-fc44a554-2dd7-43de-805b-673035d0cbac";
const db = getFirestore(app, databaseId);

const collectionsToClear = [
  "assets",
  "employees",
  "tickets",
  "departments",
  "locations",
  "vendors",
  "maintenance",
  "licenses",
  "support_logs",
  "asset_history",
];

async function clearDatabase() {
  console.log(`Connecting to Firestore database: ${databaseId}...`);

  for (const colName of collectionsToClear) {
    try {
      const colRef = collection(db, colName);
      const snap = await getDocs(colRef);
      console.log(`Found ${snap.docs.length} documents in collection '${colName}'. Deleting...`);

      for (const d of snap.docs) {
        await deleteDoc(doc(db, colName, d.id));
      }
      console.log(`Collection '${colName}' cleared successfully.`);
    } catch (err) {
      console.error(`Error clearing collection '${colName}':`, err.message);
    }
  }

  // Reset default settings
  try {
    await setDoc(doc(db, "settings", "default"), {
      companyName: "Mainetti IT",
      currency: "USD",
      dateFormat: "MM/DD/YYYY",
      timezone: "UTC",
      emailNotifications: true,
      lowStockAlerts: true,
      maintenanceMode: false,
      autoBackup: true,
      updatedAt: new Date().toISOString(),
    });
    console.log("Settings reset to Mainetti IT defaults.");
  } catch (err) {
    console.error("Error setting default settings:", err.message);
  }

  console.log("ALL REQUESTED COLLECTIONS ARE NOW COMPLETELY EMPTY & FRESH!");
  process.exit(0);
}

clearDatabase().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});

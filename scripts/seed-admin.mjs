import { initializeApp } from "firebase/app";
import { getFirestore, doc, setDoc, serverTimestamp } from "firebase/firestore";
import fs from "fs";

const configRaw = fs.readFileSync("./firebase-applet-config.json", "utf-8");
const firebaseConfig = JSON.parse(configRaw);

const app = initializeApp(firebaseConfig);
const databaseId = firebaseConfig.firestoreDatabaseId || "ai-studio-fc44a554-2dd7-43de-805b-673035d0cbac";
const db = getFirestore(app, databaseId);

async function seedAdmin() {
  console.log("Seeding default Super Admin in Firestore...");
  const adminDocRef = doc(db, "users", "admin_super");
  await setDoc(adminDocRef, {
    name: "Ronju Ahamed",
    username: "admin",
    email: "ronjuahamed24@gmail.com",
    role: "Admin",
    status: "Active",
    password: "admin123456",
    permissions: JSON.stringify(["Manage Assets", "Manage Software", "Manage Employees", "View Reports", "Manage Users", "System Settings"]),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  console.log("Default Admin created successfully! Username: admin, Password: admin123456");
  process.exit(0);
}

seedAdmin().catch(e => {
  console.error("Seeding error:", e);
  process.exit(1);
});

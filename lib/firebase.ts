import { initializeApp, getApps, getApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import firebaseConfig from "../firebase-applet-config.json";

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);

const databaseId = 
  (firebaseConfig as any).firestoreDatabaseId || 
  "ai-studio-fc44a554-2dd7-43de-805b-673035d0cbac";

export const db = getFirestore(app, databaseId);

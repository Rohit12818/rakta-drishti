import { getFirestore } from "firebase/firestore";
import firebaseConfig from "../firebase-applet-config.json";
import { app } from "./auth";

export { auth } from "./auth";
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);

import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

// Paste YOUR Firebase web app config here (Firebase console > Project settings > Your apps).
// These values are safe to publish; your Firestore rules are what protect the data.
const firebaseConfig = {
  apiKey: "AIzaSyC4Yc9EpcGMJOl5CK2Wqq0vDSeIE4M-lCM",
  authDomain: "fc27-f0aba.firebaseapp.com",
  projectId: "fc27-f0aba",
  appId: "1:7664219742:web:e7f5f597828046cb1be6cf"
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

// The admin account: the only verified email that can record results and approve players.
// Must match the email in firestore.rules (lowercase).
export const ADMIN_EMAIL = "fc27tothegame@gmail.com";

import { auth } from "../firebase";
import { OperationType, FirestoreErrorInfo } from "../types";

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid || null,
      email: auth.currentUser?.email || null,
      emailVerified: auth.currentUser?.emailVerified || null,
      isAnonymous: auth.currentUser?.isAnonymous || null,
      tenantId: auth.currentUser?.tenantId || null,
      providerInfo: auth.currentUser?.providerData?.map(provider => ({
        providerId: provider.providerId,
        email: provider.email || null,
      })) || []
    },
    operationType,
    path
  };
  
  console.error("Firestore Error Raised: ", JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Generate an anonymized randomized patient ID like "RD-8239"
export function generatePatientId(): string {
  const digits = Math.floor(1000 + Math.random() * 9000);
  return `RD-${digits}`;
}

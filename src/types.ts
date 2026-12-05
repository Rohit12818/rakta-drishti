export interface ScreeningResult {
  assessment: string;
  conjunctiva_color: string;
  pallor_present: boolean;
  anaemia_risk_category: 'low' | 'moderate' | 'high';
  confidence: 'low' | 'medium' | 'high';
  recommendation: string;
  disclaimer: string;
}

export type DispositionType = 'pending_phc_visit' | 'routine_completed';

export interface ScreeningRecord {
  id: string; // Document ID (generated)
  patientId: string; // Random short patient tracking code e.g. PT-8239
  ashaId: string; // Creator userId
  timestamp: any; // Date formatted string or ServerTimestamp
  imageBase64: string; // Base64 representation of eyelid image
  patientAge?: number;
  patientGender?: 'Male' | 'Female' | 'Other';
  result: ScreeningResult;
  disposition: DispositionType;
  notes?: string;
  isSyncedLocallyOnly?: boolean; // True if saved in offline queue and pending server sync
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

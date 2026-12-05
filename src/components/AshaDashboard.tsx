import React, { useState, useEffect, useRef } from "react";
import { 
  collection, 
  query, 
  where, 
  getDocs, 
  doc, 
  setDoc, 
  updateDoc, 
  deleteDoc,
  getDoc,
  serverTimestamp 
} from "firebase/firestore";
import { db, auth } from "../firebase";
import { 
  Plus, 
  History, 
  BarChart2, 
  Camera, 
  AlertTriangle, 
  CheckCircle, 
  ArrowRight, 
  RefreshCw, 
  Trash2, 
  HelpCircle,
  FileImage,
  LogOut,
  User,
  Heart,
  Search,
  Check,
  Award,
  BookOpen,
  MessageSquare,
  Sparkles,
  ChevronDown,
  ChevronUp,
  Globe,
  Volume2,
  VolumeX,
  Play,
  Square,
  Info,
  Laptop,
  Smartphone
} from "lucide-react";
import { ScreeningRecord, ScreeningResult, DispositionType, OperationType } from "../types";
import { handleFirestoreError, generatePatientId } from "../utils/firestore-helper";
import { translations, SUPPORTED_LANGUAGES, LanguageCode } from "../utils/translations";
import { ruralEducationTranslations } from "../utils/ruralEducation";

import { isScreeningResult } from "../utils/screening";
import { simulatePreset, trainingRecordsKey, type Preset } from "../utils/training";
import { requestAnalysis } from "../utils/request";

// HEALTHY CONJUNCTIVA PRESET (Beautiful high resolution sample base64 placeholder to simulate prediction)
const HEALTHY_EYELID_PRESET = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="; // Mock base64 pixel
const PALE_EYELID_PRESET = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQHwAEhQGAhKmMIQAAAABJRU5ErkJggg=="; // Mock pale base64 pixel
const MODERATE_EYELID_PRESET = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDgAEhQGAhKmMIQAAAABJRU5ErkJggg=="; // Mock moderate base64 pixel

const REGIONAL_ALERTS = [
  { lang: "Hindi (हिन्दी)", text: "तत्काल प्राथमिक स्वास्थ्य केंद्र (PHC) से संपर्क करें!" },
  { lang: "Marathi (मराठी)", text: "तातडीने प्राथमिक आरोग्य केंद्राशी (PHC) संपर्क साधा!" },
  { lang: "Tamil (தமிழ்)", text: "உடனே ஆரம்ப சுகாதார நிலையத்தை (PHC) அணுகவும்!" },
  { lang: "Telugu (తెలుగు)", text: "வெంటనే ప్రాథమిక ఆరోగ్య కేంద్రం (PHC) ను సంప్రદించండి!" },
  { lang: "Bengali (বাংলা)", text: "অবিলম্বে প্রাথমিক স্বাস্থ্য কেন্দ্রে (PHC) যোগাযোগ করুন!" },
  { lang: "Kannada (ಕನ್ನಡ)", text: "ಕೂಡಲೇ ಪ್ರಾಥಮಿಕ आरोग्य केंद्रವನ್ನು (PHC) ಸಂಪರ್ಕಿಸಿ!" },
  { lang: "Gujarati (ગુજરાતી)", text: "તાત્કાલિક પ્રાથમિક આરોગ્ય કેન્દ્ર (PHC) નો સંપર્ક કરો!" },
  { lang: "Malayalam (മലയാളം)", text: "ഉടൻ തന്നെ പ്രാഥമിക ആരോഗ്യ കേന്ദ്രവുമായി (PHC) ബന്ധപ്പെടുക!" },
  { lang: "Punjabi (ਪੰਜਾਬী)", text: "ਤੁਰੰਤ ਪ੍ਰਾਇਮਰੀ ਹੈਲਥ ਸੈਂਟਰ (PHC) ਨਾਲ ਸੰਪਰਕ ਕਰੋ!" }
];

interface AshaDashboardProps {
  user: {
    uid: string;
    email: string | null;
  };
  training: boolean;
  onLogout: () => void;
}

export default function AshaDashboard({ user, training, onLogout }: AshaDashboardProps) {
  const [selectedLang, setSelectedLang] = useState<LanguageCode>(() => {
    return (localStorage.getItem("rakta_drishti_lang") as LanguageCode) || "en";
  });

  const t = (key: string): string => {
    return translations[selectedLang]?.[key] || translations["en"]?.[key] || key;
  };

  const handleLangChange = (newLang: LanguageCode) => {
    setSelectedLang(newLang);
    localStorage.setItem("rakta_drishti_lang", newLang);
  };

  const [activeTab, setActiveTab] = useState<"new" | "history" | "analytics" | "education" | "chatbot">("new");
  const [deviceMode, setDeviceMode] = useState<"auto" | "laptop" | "android">("auto");
  const [windowWidth, setWindowWidth] = useState(typeof window !== "undefined" ? window.innerWidth : 1024);

  useEffect(() => {
    const handleResize = () => setWindowWidth(window.innerWidth);
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  const isMobileView = deviceMode === "android" || (deviceMode === "auto" && windowWidth < 768);
  const showAndroidFrame = deviceMode === "android" && windowWidth >= 768;
  const [screenings, setScreenings] = useState<ScreeningRecord[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  
  // Gemini Chatbot State
  const [chatMessages, setChatMessages] = useState<{ role: "user" | "model"; text: string; timestamp: string }[]>([
    {
      role: "model",
      text: "Namaste! Ask about photo capture, screening terminology, or follow-up workflows. Please omit patient names and identifying details.",
      timestamp: new Date().toISOString()
    }
  ]);
  const [chatInput, setChatInput] = useState("");
  const [chatLoading, setChatLoading] = useState(false);

  // Gemini Intelligence State
  const [intelReports, setIntelReports] = useState<Record<string, string>>({});
  const [intelLoading, setIntelLoading] = useState<Record<string, boolean>>({});
  const [expandedIntelRecords, setExpandedIntelRecords] = useState<Record<string, boolean>>({});
  
  // New Screening State
  const [patientId, setPatientId] = useState(generatePatientId());
  const [patientAge, setPatientAge] = useState<number | "">("");
  const [patientGender, setPatientGender] = useState<"Male" | "Female" | "Other" | "">("");
  const [notes, setNotes] = useState("");
  const [selectedPhotoSource, setSelectedPhotoSource] = useState<"camera" | "upload" | Preset>(training ? "preset_healthy" : "upload");
  const [customPhotoBase64, setCustomPhotoBase64] = useState<string | null>(null);
  const [customPhotoName, setCustomPhotoName] = useState<string>("");
  const [screeningResult, setScreeningResult] = useState<ScreeningResult | null>(null);
  const [notice, setNotice] = useState("");
  const [pendingSave, setPendingSave] = useState<ScreeningRecord | null>(null);
  const [savedTo, setSavedTo] = useState<"cloud" | "device" | "training" | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [processingStatus, setProcessingStatus] = useState("");
  
  // Camera feed states
  const streamRef = useRef<MediaStream | null>(null);
  const uploadRevision = useRef(0);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    setScreeningResult(null);
    setSavedTo(null);
    setPendingSave(null);
    setNotice("");
  }, [patientId, patientAge, patientGender, notes, customPhotoBase64]);

  const [cameraError, setCameraError] = useState<string>("");

  // Search & Filter State
  const [searchTerm, setSearchTerm] = useState("");
  const [riskFilter, setRiskFilter] = useState<"all" | "high" | "moderate" | "low">("all");
  const [syncFilter, setSyncFilter] = useState<"all" | "synced" | "offline">("all");

  // Voice Intelligence State for Simplified Local Anemia Education
  const [currentlySpeakingId, setCurrentlySpeakingId] = useState<string | null>(null);
  const [isSpeakingResult, setIsSpeakingResult] = useState<boolean>(false);

  const speakText = (text: string, id: string | null = null, isResult = false) => {
    if (!window.speechSynthesis) {
      console.warn("Voice synthesis is not supported on this device/browser.");
      return;
    }
    
    window.speechSynthesis.cancel(); // Cancel any current speech

    if (id && currentlySpeakingId === id) {
      setCurrentlySpeakingId(null);
      return;
    }
    if (isResult && isSpeakingResult) {
      setIsSpeakingResult(false);
      return;
    }

    const cleanText = text.replace(/[*#_\\`[\]()]/g, " "); // Strip markdown or symbols
    const utterance = new SpeechSynthesisUtterance(cleanText);
    
    // Map selected language to Indian locales
    const langLocales: Record<string, string> = {
      en: "en-IN",
      hi: "hi-IN",
      bn: "bn-IN",
      te: "te-IN",
      mr: "mr-IN",
      ta: "ta-IN",
      gu: "gu-IN",
      kn: "kn-IN",
      ml: "ml-IN",
      or: "or-IN",
      pa: "pa-IN",
      as: "as-IN"
    };

    const targetLocale = langLocales[selectedLang] || "en-IN";
    utterance.lang = targetLocale;
    utterance.rate = 0.82; // Comfortably slow speed for rural healthcare volunteers
    utterance.pitch = 1.0; 

    try {
      const voices = window.speechSynthesis.getVoices();
      const matchedVoice = voices.find(v => v.lang.startsWith(targetLocale) || v.lang.includes(selectedLang));
      if (matchedVoice) {
        utterance.voice = matchedVoice;
      }
    } catch (e) {
      console.warn("Could not load native voice:", e);
    }

    if (id) {
      setCurrentlySpeakingId(id);
      setIsSpeakingResult(false);
    } else if (isResult) {
      setIsSpeakingResult(true);
      setCurrentlySpeakingId(null);
    }

    utterance.onend = () => {
      if (id) setCurrentlySpeakingId(null);
      if (isResult) setIsSpeakingResult(false);
    };

    utterance.onerror = () => {
      if (id) setCurrentlySpeakingId(null);
      if (isResult) setIsSpeakingResult(false);
    };

    window.speechSynthesis.speak(utterance);
  };

  const stopSpeaking = () => {
    if (window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
    setCurrentlySpeakingId(null);
    setIsSpeakingResult(false);
  };

  useEffect(() => {
    return () => {
      if (window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const canUseCloud = () => !training && auth.currentUser?.uid === user.uid;
  const queueKey = training ? trainingRecordsKey : `offline_screenings_${user.uid}`;
  const recordStorage = training ? sessionStorage : localStorage;
  const syncInProgress = useRef(false);
  // Network State
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [historyError, setHistoryError] = useState("");
  const [syncingQueue, setSyncingQueue] = useState(false);

  // Sync state & Offline queue loading state
  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    // Initial history fetch
    fetchScreeningsHistory();

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      stopCamera();
    };
  }, []);

  // Sync screenings when coming online
  useEffect(() => {
    if (isOnline) {
      syncOfflineQueue();
    }
  }, [isOnline]);

  const getLocalOfflineQueue = (): ScreeningRecord[] =>
    JSON.parse(recordStorage.getItem(queueKey) || "[]");

  const saveLocalOfflineQueue = (records: ScreeningRecord[]) =>
    recordStorage.setItem(queueKey, JSON.stringify(records));

  const cacheKey = `recordings_cache_${user.uid}`;
  const fetchScreeningsHistory = async () => {
    setLoadingHistory(true);
    setHistoryError("");
    try {
      let records: ScreeningRecord[] = [];
      if (isOnline && canUseCloud()) {
        try {
          const snapshot = await getDocs(query(collection(db, "screenings"), where("ashaId", "==", user.uid)));
          records = snapshot.docs.map(item => {
            const data = item.data();
            return { ...data, id: item.id, timestamp: data.timestamp?.toDate?.().toISOString() ?? data.timestamp,
              isSyncedLocallyOnly: false } as ScreeningRecord;
          });
          try { localStorage.setItem(cacheKey, JSON.stringify(records)); } catch { /* Cache is optional. */ }
        } catch {
          setHistoryError("Cloud history is unavailable. Showing records stored on this device.");
          records = JSON.parse(localStorage.getItem(cacheKey) || "[]");
        }
      } else if (!training) {
        records = JSON.parse(localStorage.getItem(cacheKey) || "[]");
      }
      const byId = new Map(records.filter(record => !record.isSyncedLocallyOnly).map(record => [record.id, record]));
      for (const record of getLocalOfflineQueue()) {
        if (!byId.has(record.id)) byId.set(record.id, { ...record, isSyncedLocallyOnly: true });
      }
      setScreenings([...byId.values()].sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp)));
    } catch {
      setHistoryError("Screening history could not be loaded.");
    } finally {
      setLoadingHistory(false);
    }
  };

  const cloudRecord = (record: ScreeningRecord) => ({
    patientId: record.patientId, ashaId: record.ashaId, timestamp: serverTimestamp(),
    imageBase64: record.imageBase64, patientAge: record.patientAge ?? null,
    patientGender: record.patientGender ?? null, result: record.result,
    disposition: record.disposition, notes: record.notes ?? "",
  });

  const syncOfflineQueue = async () => {
    if (syncInProgress.current || !canUseCloud()) return;
    syncInProgress.current = true;
    setSyncingQueue(true);
    try {
      for (const record of getLocalOfflineQueue()) {
        if (!canUseCloud()) break;
        if (legacySimulation(record)) continue;
        const ref = doc(db, "screenings", record.id);
        // Creates can be retried after the server acknowledged a previous write.
        // Firestore rules disallow reading a missing document, so try a create first.
        try {
          await setDoc(ref, cloudRecord(record));
        } catch {
          const existing = await getDoc(ref);
          if (!existing.exists() || existing.data().ashaId !== user.uid ||
              existing.data().patientId !== record.patientId ||
              existing.data().imageBase64 !== record.imageBase64) continue;
          await updateDoc(ref, { disposition: record.disposition, notes: record.notes ?? "" });
        }
        const current = getLocalOfflineQueue();
        const latest = current.find(item => item.id === record.id);
        if (latest?.notes === record.notes && latest?.disposition === record.disposition) {
          saveLocalOfflineQueue(current.filter(item => item.id !== record.id));
        }
      }
    } catch {
      setNotice("Some records are waiting to sync.");
    } finally {
      syncInProgress.current = false;
      setSyncingQueue(false);
      void fetchScreeningsHistory();
    }
  };

  function stopCamera() {
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
  }

  useEffect(() => {
    if (selectedPhotoSource !== "camera" || activeTab !== "new" || customPhotoBase64) return;
    let active = true;
    setCameraError("");
    async function connect() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
        if (!active) {
          stream.getTracks().forEach(track => track.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) videoRef.current.srcObject = stream;
      } catch {
        if (active) {
          setCameraError("Camera unavailable. Choose a photo from your device.");
          setSelectedPhotoSource("upload");
        }
      }
    }
    void connect();
    return () => { active = false; stopCamera(); };
  }, [selectedPhotoSource, activeTab, customPhotoBase64]);

  // Capture frame from local camera
  const handleCapturePhoto = () => {
    if (videoRef.current && canvasRef.current) {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      const ctx = canvas.getContext("2d");
      
      if (ctx) {
        // High fidelity downscaling to max 1024px to keep payloads extremely lightweight and predictions super fast
        const maxDim = 1024;
        let width = video.videoWidth;
        let height = video.videoHeight;
        if (!width || !height) return;
        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        canvas.width = width;
        canvas.height = height;
        ctx.drawImage(video, 0, 0, width, height);
        
        // Convert canvas image frame to highly optimized base64 at 0.75 compress quality
        const dataUrl = canvas.toDataURL("image/jpeg", 0.75);
        setCustomPhotoBase64(dataUrl);
        setCustomPhotoName("Captured_Conjunctiva_Photo.jpg");
        stopCamera();
      }
    }
  };

  // Photo manual file upload with auto-downscaling and high compression optimization
  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const revision = ++uploadRevision.current;
      setCustomPhotoBase64(null);
      setScreeningResult(null);
      setSavedTo(null);
      setPendingSave(null);
      setNotice("");
      const reportError = () => {
        if (revision === uploadRevision.current) setNotice("The image could not be opened. Choose another photo.");
      };
      const reader = new FileReader();
      reader.onerror = reportError;
      reader.onload = () => {
        const img = new Image();
        img.onerror = reportError;
        img.onload = () => {
          if (revision !== uploadRevision.current) return;
          const canvas = document.createElement("canvas");
          const ctx = canvas.getContext("2d");
          if (ctx) {
            const maxDim = 1024;
            let width = img.width;
            let height = img.height;
            if (width > maxDim || height > maxDim) {
              if (width > height) {
                height = Math.round((height * maxDim) / width);
                width = maxDim;
              } else {
                width = Math.round((width * maxDim) / height);
                height = maxDim;
              }
            }
            canvas.width = width;
            canvas.height = height;
            ctx.drawImage(img, 0, 0, width, height);
            const optimizedBase64 = canvas.toDataURL("image/jpeg", 0.75);
            setCustomPhotoBase64(optimizedBase64);
          } else {
            reportError();
          }
        };
        img.src = reader.result as string;
        setCustomPhotoName(file.name);
      };
      reader.readAsDataURL(file);
    }
  };

  function selectPhotoSource(source: typeof selectedPhotoSource) {
    uploadRevision.current++;
    setSelectedPhotoSource(source);
    setCustomPhotoBase64(null);
    setCustomPhotoName("");
    setScreeningResult(null);
    setSavedTo(null);
    setPendingSave(null);
    setNotice("");
  }

  async function saveAssessment(record: ScreeningRecord, retry = false) {
    setNotice("");
    try {
      if (canUseCloud() && navigator.onLine) {
        const ref = doc(db, "screenings", record.id);
        try {
          await setDoc(ref, cloudRecord(record));
        } catch (error) {
          if (!retry) throw error;
          const previous = await getDoc(ref);
          if (!previous.exists() || previous.data().ashaId !== record.ashaId ||
              previous.data().patientId !== record.patientId ||
              previous.data().imageBase64 !== record.imageBase64) throw error;
        }
        setSavedTo("cloud");
      } else {
        const queue = getLocalOfflineQueue();
        if (!queue.some(item => item.id === record.id)) {
          saveLocalOfflineQueue([...queue, { ...record, isSyncedLocallyOnly: true }]);
        }
        setSavedTo(training ? "training" : "device");
      }
      setPendingSave(null);
      void fetchScreeningsHistory();
    } catch {
      setPendingSave(record);
      setNotice(t("save_unconfirmed"));
    }
  }

  async function retrySave() {
    if (!pendingSave || isProcessing) return;
    setIsProcessing(true);
    setProcessingStatus("Saving record…");
    try {
      await saveAssessment(pendingSave, true);
    } finally {
      setIsProcessing(false);
    }
  }

  const handleExecuteScreening = async () => {
    if (isProcessing) return;
    setScreeningResult(null);
    setSavedTo(null);
    setPendingSave(null);
    setNotice("");
    if (!patientId.trim() || patientId.trim().length > 128 ||
        (patientAge !== "" && (!Number.isInteger(patientAge) || patientAge < 0 || patientAge > 125))) {
      setNotice("Enter a patient code and check the age.");
      return;
    }
    setIsProcessing(true);
    setProcessingStatus("Preparing screening result…");
    try {
      let result: ScreeningResult;
      let image = customPhotoBase64;
      if (training && selectedPhotoSource !== "camera" && selectedPhotoSource !== "upload") {
        result = simulatePreset(selectedPhotoSource);
        image = { preset_healthy: HEALTHY_EYELID_PRESET, preset_pale: PALE_EYELID_PRESET,
          preset_moderate: MODERATE_EYELID_PRESET }[selectedPhotoSource];
      } else {
        if (training || !image) {
          setNotice(training ? "Choose a training preset. Sign in to screen a photo." : "Capture or select a photo first.");
          return;
        }
        const response = await requestAnalysis("/api/screen", { imageBase64: image, lang: selectedLang });
        if (response.status === 422) {
          setNotice("The image could not be assessed. Retake the photo. No risk category was issued.");
          return;
        }
        if (!response.ok) throw new Error("Screening unavailable");
        const data: unknown = await response.json();
        if (!isScreeningResult(data)) throw new Error("Incomplete screening response");
        result = data;
      }
      setScreeningResult(result);
      const saveToCloud = canUseCloud() && navigator.onLine;
      const record: ScreeningRecord = {
        id: `scr_${crypto.randomUUID()}`, patientId: patientId.trim(), ashaId: user.uid,
        timestamp: new Date().toISOString(), imageBase64: image, result,
        patientAge: patientAge === "" ? undefined : patientAge, patientGender: patientGender || undefined,
        notes, disposition: result.anaemia_risk_category === "low" ? "routine_completed" : "pending_phc_visit",
        isSyncedLocallyOnly: !saveToCloud,
      };
      await saveAssessment(record);
    } catch {
      setNotice(t("screening_failed"));
    } finally {
      setIsProcessing(false);
    }
  };

  // Update disposition status (PHC visit completed vs pending referral)
  const handleUpdateDisposition = async (record: ScreeningRecord, newStatus: DispositionType) => {
    try {
      if (record.isSyncedLocallyOnly || training) {
        // Update item directly in the offline queue
        const queue = getLocalOfflineQueue();
        const updated = queue.map(rec => rec.id === record.id ? { ...rec, disposition: newStatus } : rec);
        saveLocalOfflineQueue(updated);
        fetchScreeningsHistory();
        return;
      }

      const docRef = doc(db, "screenings", record.id);
      
      // We implement strict rule updates: only can update disposition and notes
      await updateDoc(docRef, {
        disposition: newStatus
      });

      alert(`Patient referral disposition updated to: ${newStatus === "routine_completed" ? "Routine Completed" : "Pending PHC Visit"}`);
      fetchScreeningsHistory();
    } catch (err) {
      console.error("Update disposition failed:", err);
      handleFirestoreError(err, OperationType.UPDATE, `screenings/${record.id}`);
    }
  };

  // Update notes
  const handleUpdateNotes = async (record: ScreeningRecord, newNotes: string) => {
    try {
      if (record.isSyncedLocallyOnly || training) {
        const queue = getLocalOfflineQueue();
        const updated = queue.map(rec => rec.id === record.id ? { ...rec, notes: newNotes } : rec);
        saveLocalOfflineQueue(updated);
        fetchScreeningsHistory();
        return;
      }

      const docRef = doc(db, "screenings", record.id);
      await updateDoc(docRef, {
        notes: newNotes
      });
      fetchScreeningsHistory();
    } catch (err) {
      console.error("Update notes failed:", err);
      handleFirestoreError(err, OperationType.UPDATE, `screenings/${record.id}`);
    }
  };

  // Trigger Gemini Intelligence report compilation
  const triggerGeminiIntelligence = async (record: ScreeningRecord) => {
    // If report of this record has already been compiled, toggle visibility
    if (intelReports[record.id]) {
      setExpandedIntelRecords(prev => ({
        ...prev,
        [record.id]: !prev[record.id]
      }));
      return;
    }

    setIntelLoading(prev => ({ ...prev, [record.id]: true }));

    try {
      const res = await requestAnalysis("/api/intelligence", { record: {
        patientAge: record.patientAge, patientGender: record.patientGender, result: record.result,
        notes: record.notes, disposition: record.disposition,
      }, lang: selectedLang });

      if (!res.ok) {
        throw new Error("Server failed to respond with analysis.");
      }

      const data = await res.json();
      setIntelReports(prev => ({
        ...prev,
        [record.id]: data.analysis
      }));
      setExpandedIntelRecords(prev => ({
        ...prev,
        [record.id]: true
      }));
    } catch (err: any) {
      alert("The case advisory is unavailable. Please retry.");
    } finally {
      setIntelLoading(prev => ({ ...prev, [record.id]: false }));
    }
  };

  // Delete screening log (allowed in rules)
  const handleDeleteRecord = async (recordId: string, isSyncedOnly: boolean) => {
    if (!window.confirm("Are you sure you want to delete this screening record permanently?")) return;

    try {
      if (isSyncedOnly || training) {
        const queue = getLocalOfflineQueue();
        const updated = queue.filter(rec => rec.id !== recordId);
        saveLocalOfflineQueue(updated);
      } else {
        await deleteDoc(doc(db, "screenings", recordId));
      }
      alert("Screening record successfully removed.");
      fetchScreeningsHistory();
    } catch (err) {
      console.error("Delete record failed:", err);
      handleFirestoreError(err, OperationType.DELETE, `screenings/${recordId}`);
    }
  };

  // Compute stats for analytics dashboard
  const legacySimulation = (record: ScreeningRecord) => !training &&
    (record.result.disclaimer?.includes("screening simulation as backup") ||
      [HEALTHY_EYELID_PRESET, MODERATE_EYELID_PRESET, PALE_EYELID_PRESET].includes(record.imageBase64));
  const reviewable = screenings.filter(record => !legacySimulation(record));
  const highRiskCount = reviewable.filter(s => s.result.anaemia_risk_category === "high").length;
  const moderateRiskCount = reviewable.filter(s => s.result.anaemia_risk_category === "moderate").length;
  const lowRiskCount = reviewable.filter(s => s.result.anaemia_risk_category === "low").length;
  const totalCount = reviewable.length;
  
  const completedFollowUps = reviewable.filter(
    s => (s.result.anaemia_risk_category === "high" || s.result.anaemia_risk_category === "moderate") && s.disposition === "routine_completed"
  ).length;
  const pendingFollowUps = reviewable.filter(
    s => (s.result.anaemia_risk_category === "high" || s.result.anaemia_risk_category === "moderate") && s.disposition === "pending_phc_visit"
  ).length;
  const followUpRate = (highRiskCount + moderateRiskCount) > 0 ? Math.round((completedFollowUps / (highRiskCount + moderateRiskCount)) * 100) : 100;

  // Filter list
  const filteredScreenings = screenings.filter(record => {
    const matchesSearch = record.patientId.toLowerCase().includes(searchTerm.toLowerCase()) || 
                          (record.notes && record.notes.toLowerCase().includes(searchTerm.toLowerCase()));
    const matchesRisk = riskFilter === "all" || (!legacySimulation(record) && record.result.anaemia_risk_category === riskFilter);
    const matchesSync = syncFilter === "all" || 
                        (syncFilter === "offline" && record.isSyncedLocallyOnly) ||
                        (syncFilter === "synced" && !record.isSyncedLocallyOnly);
    return matchesSearch && matchesRisk && matchesSync;
  });

  return (
    <div className={`min-h-screen transition-all duration-300 bg-[#F9F3EC] ${
      showAndroidFrame 
        ? "flex flex-col justify-center items-center py-6 select-none bg-[radial-gradient(#e7b8c8_1px,transparent_1px)] [background-size:16px_16px]" 
        : "flex flex-col font-sans select-text"
    }`}>
      
      {/* Desktop Companion Strip for testing conveniency */}
      {showAndroidFrame && (
        <div className="max-w-[395px] w-full bg-[#202020] border border-slate-800 text-zinc-300 px-4 py-2.5 rounded-t-2xl flex items-center justify-between text-[11px] font-medium tracking-wide shadow-md shrink-0">
          <div className="flex items-center gap-1.5 text-zinc-300">
            <span className="h-2 w-2 rounded-full bg-clinical-mint animate-pulse"></span>
            <span className="font-bold text-clinical-mint uppercase text-[9px] tracking-wider">Mobile Sandbox</span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setDeviceMode("laptop")}
              className="px-2 py-0.5 rounded bg-transparent hover:bg-slate-800 text-zinc-400 hover:text-white font-semibold transition-all cursor-pointer"
            >
              🖥️ Laptop Portal
            </button>
          </div>
        </div>
      )}

      {/* Dual Column Layout Row for Mockup and Guidelines Sidebar */}
      <div className={showAndroidFrame ? "flex flex-col lg:flex-row items-center lg:items-start justify-center gap-8 lg:gap-12 max-w-6xl w-full mx-auto px-4" : "flex flex-col flex-grow w-full"}>

        {/* Simulated Device Container Shell */}
        <div className={`relative flex flex-col transition-all duration-300 ${
          showAndroidFrame 
            ? "w-[395px] h-[785px] bg-[#F9F3EC] border-[10px] border-slate-950 rounded-b-[42px] rounded-t-none shadow-[0_25px_60px_-15px_rgba(177,69,110,0.12)] overflow-hidden select-text" 
            : "flex-1 flex flex-col"
        }`}>

        {/* Dynamic Notch for mobile sandbox preview */}
        {showAndroidFrame && (
          <div className="absolute top-2.5 left-1/2 transform -translate-x-1/2 h-4 w-28 bg-slate-950 rounded-full z-50 flex items-center justify-center gap-1 shrink-0">
            <span className="h-1 w-1 rounded-full bg-zinc-800"></span>
            <span className="h-1 w-1 rounded-full bg-indigo-950/20"></span>
          </div>
        )}

        {/* Dynamic Android Status Bar */}
        {showAndroidFrame && (
          <div className="bg-slate-950 text-white px-5 pt-6 pb-1.5 flex justify-between items-center text-[10px] font-semibold tracking-wider select-none shrink-0 z-40">
            <span className="font-sans">12:01 PM</span>
            <div className="flex items-center gap-2 scale-90 origin-right">
              <span className="bg-clinical-blue/20 text-clinical-blue px-1 border border-clinical-blue/30 text-[8px] rounded font-bold uppercase tracking-widest scale-95 leading-none">VoLTE 5G</span>
              <Globe className="h-3 w-3 text-zinc-500" />
              <div className="flex items-end gap-0.5 h-2.5">
                <span className="w-0.5 h-1 bg-white rounded-2xs"></span>
                <span className="w-0.5 h-1.5 bg-white rounded-2xs"></span>
                <span className="w-0.5 h-2 bg-white rounded-2xs"></span>
                <span className="w-0.5 h-2.5 bg-white rounded-2xs"></span>
              </div>
              <span className="text-[8px] border border-white/20 px-0.5 rounded">100%</span>
            </div>
          </div>
        )}

        {/* COMPACT MOBILE IN-APP HEADER BAR */}
        {isMobileView ? (
          <header className="bg-white border-b border-slate-100 px-4 py-3 sticky top-0 z-40 shadow-xs select-none shrink-0">
            <div className="flex justify-between items-center gap-2">
              <div className="flex items-center gap-2.5">
                <div className="h-8 w-8 rounded-lg bg-clinical-blue text-white flex items-center justify-center font-bold text-sm shrink-0 shadow-sm">
                  RD
                </div>
                <div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-display font-semibold text-sm text-clinical-navy tracking-tight uppercase">Rakta Drishti</span>
                    <span className="text-[8px] bg-slate-50 text-slate-500 px-1.5 py-0.2 border border-slate-200 font-bold uppercase tracking-wider rounded-full">v2 Mobile</span>
                  </div>
                  <p className="text-[9px] text-slate-400 leading-none mt-0.5">{t("brand_sub")}</p>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <div className={`h-1.5 w-1.5 rounded-full ${isOnline ? "bg-emerald-500 animate-pulse" : "bg-amber-500"}`} title={isOnline ? "Online" : "Offline"}></div>
                
                {/* Embedded dynamic layout mode trigger */}
                  <button
                    onClick={() => setDeviceMode("laptop")}
                    className="p-1 rounded-md text-[10px] font-semibold text-slate-500 bg-slate-50 hover:bg-slate-100 cursor-pointer"
                    aria-label="Switch to laptop layout"
                  >
                    <Laptop className="h-4 w-4" />
                  </button>
                  <button type="button" aria-label="Log out" onClick={onLogout} className="p-1">
                    <LogOut className="h-4 w-4" />
                  </button>

                <div className="inline-flex items-center bg-slate-50 border border-slate-200 py-0.5 px-1.5 rounded-md text-[9px] font-semibold text-slate-600">
                  <Globe className="h-3 w-3 text-slate-400 mr-0.5" />
                  <select
                    aria-label="Language" value={selectedLang}
                    onChange={(e) => handleLangChange(e.target.value as LanguageCode)}
                    className="bg-transparent text-slate-600 font-bold border-none outline-none cursor-pointer text-[9px] uppercase font-sans"
                  >
                    {SUPPORTED_LANGUAGES.map((langDef) => (
                      <option key={langDef.code} value={langDef.code} className="bg-white text-slate-900">
                        {langDef.code.toUpperCase()}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          </header>
        ) : (
          /* TRADITIONAL LAPTOP HEADER BAR */
          <header className="bg-white border-b border-slate-100 sticky top-0 z-50 px-4 md:px-8 py-3.5 shadow-sm select-none shrink-0 font-sans">
            <div className="max-w-7xl mx-auto flex flex-col lg:flex-row justify-between items-center gap-4">
              
              <div className="flex items-center gap-4">
                <div className="h-10 w-10 rounded-xl bg-gradient-to-tr from-clinical-blue to-clinical-blue/95 text-white flex items-center justify-center font-bold text-lg shadow-sm border border-clinical-blue/20 shrink-0 select-none">
                  RD
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-display font-semibold text-2.5xl text-clinical-navy tracking-tight uppercase">{t("brand_title")}</span>
                    <span className="text-[10px] bg-clinical-blue/10 text-clinical-blue px-2.5 py-0.5 border border-clinical-blue/25 font-bold uppercase tracking-wider font-sans rounded-full">Mobile API v2</span>
                  </div>
                  <p className="text-xs text-clinical-text-secondary font-medium tracking-normal mt-0.5 leading-none">{t("brand_sub")}</p>
                </div>
              </div>

              <div className="flex items-center gap-3 flex-wrap justify-center font-sans">
                {/* Sandbox view switch toggler */}
                <div className="inline-flex bg-slate-100 p-0.5 rounded-lg border border-slate-200 items-center mr-1">
                  <button
                    onClick={() => setDeviceMode("laptop")}
                    className={`px-3 py-1 rounded-md text-xs font-semibold gap-1.5 flex items-center transition-all cursor-pointer ${
                      deviceMode === "laptop" ? "bg-white text-slate-900 shadow-sm border border-slate-200/10" : "text-slate-500 hover:text-slate-900"
                    }`}
                  >
                    <Laptop className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Laptop Portal</span>
                  </button>
                  <button
                    onClick={() => setDeviceMode("android")}
                    className="px-3 py-1 rounded-md text-xs font-semibold gap-1.5 flex items-center transition-all cursor-pointer text-slate-500 hover:text-slate-900"
                  >
                    <Smartphone className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Android App</span>
                  </button>
                </div>

                {/* Network & Cloud Synchronization Badge */}
                <div className={`inline-flex items-center gap-2 px-3 py-1 text-xs font-bold rounded-full border ${
                  isOnline ? "bg-emerald-50 text-emerald-800 border-emerald-200" : "bg-amber-50 text-amber-800 border-amber-200"
                }`}>
                  <span className={`h-2 w-2 rounded-full bg-emerald-500 ${isOnline ? "animate-pulse" : "bg-amber-500 animate-pulse"}`}></span>
                  {isOnline ? t("online") : t("offline")}
                </div>

                {/* Offline Sync Area */}
                {!training && !isOnline && getLocalOfflineQueue().length > 0 && (
                  <div className="text-xs font-bold bg-amber-100 text-amber-850 px-2.5 py-1 rounded-lg border border-amber-200 shadow-xs">
                    {getLocalOfflineQueue().length} {getLocalOfflineQueue().length === 1 ? "screening saved locally" : "screenings saved locally"}
                  </div>
                )}

                {!training && isOnline && getLocalOfflineQueue().length > 0 && (
                  <button
                    onClick={syncOfflineQueue}
                    disabled={syncingQueue}
                    className="inline-flex items-center gap-1.5 bg-clinical-blue hover:bg-clinical-blue/95 disabled:bg-clinical-blue/60 text-white font-bold text-xs px-3.5 py-1.5 rounded-lg border border-clinical-blue/20 shadow-sm transition-all cursor-pointer"
                  >
                    <RefreshCw className={`h-3 w-3 ${syncingQueue ? "animate-spin" : ""}`} />
                    Sync {getLocalOfflineQueue().length} {getLocalOfflineQueue().length === 1 ? "Record" : "Records"} to Cloud
                  </button>
                )}

                {/* Indian State Language Switcher */}
                <div className="inline-flex items-center gap-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 px-3 py-1.5 rounded-lg shadow-xs transition-all text-xs font-medium">
                  <Globe className="h-3.5 w-3.5 text-slate-500" />
                  <select
                    aria-label="Language" value={selectedLang}
                    onChange={(e) => handleLangChange(e.target.value as LanguageCode)}
                    className="bg-transparent text-slate-700 font-semibold border-none outline-none cursor-pointer text-xs"
                  >
                    {SUPPORTED_LANGUAGES.map((langDef) => (
                      <option key={langDef.code} value={langDef.code} className="bg-white text-slate-900 font-semibold font-sans">
                        {langDef.flag} {langDef.nativeName} ({langDef.code.toUpperCase()})
                      </option>
                    ))}
                  </select>
                </div>

                {/* ASHA User profile */}
                <div className="inline-flex items-center gap-1.5 bg-white border border-slate-200 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-705 shadow-xs">
                  <User className="h-4 w-4 text-slate-400" />
                  <span className="max-w-[125px] truncate">{user.email || "demo@rakti.gov.in"}</span>
                </div>

                {/* Logout button */}
                <button
                   onClick={onLogout}
                   className="p-2 bg-white hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200 text-slate-500 border border-slate-200 rounded-lg transition-all shadow-xs cursor-pointer focus:outline-none"
                   title="Logout session"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </div>

            </div>
          </header>
        )}

      {/* Primary Tab Navigation */}
      {!isMobileView && (
        <div className="bg-white border-b border-slate-100 shadow-xs select-none shrink-0 font-sans">
          <div className="max-w-7xl mx-auto px-4 md:px-8">
            <nav className="flex gap-2 py-2 overflow-x-auto">
              {[
                { id: "new", label: t("tab_new"), icon: Camera },
                { id: "history", label: t("tab_history"), icon: History, badge: screenings.length },
                { id: "analytics", label: t("tab_analytics"), icon: BarChart2 },
                { id: "chatbot", label: t("tab_chatbot"), icon: MessageSquare },
                { id: "education", label: t("tab_education"), icon: Award }
              ].map((tab) => {
                const TabIcon = tab.icon;
                const isActive = activeTab === tab.id;
                // Dynamically strip numbers and developer-centric double-slashes
                const cleanLabel = tab.label.includes("//") 
                  ? tab.label.split("//")[1].trim() 
                  : tab.label;
                return (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id as any)}
                    className={`px-4 py-2 rounded-lg font-semibold text-xs uppercase tracking-wider flex items-center gap-2 whitespace-nowrap transition-all cursor-pointer ${
                      isActive 
                        ? "bg-clinical-blue/10 text-clinical-blue shadow-xs border border-clinical-blue/10" 
                        : "text-slate-600 hover:bg-slate-50 hover:text-slate-900 border border-transparent"
                    }`}
                  >
                    <TabIcon className={`h-4 w-4 ${isActive ? 'text-clinical-blue' : 'text-slate-450'}`} />
                    {cleanLabel}
                    {tab.badge !== undefined && tab.badge > 0 && (
                      <span className={`ml-1 px-1.5 py-0.5 text-[10px] rounded-full font-bold ${
                        isActive ? 'bg-clinical-blue text-white' : 'bg-slate-100 text-slate-600'
                      }`}>
                        {tab.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>
        </div>
      )}

      {/* Main Container Content */}
      <main className={isMobileView ? "flex-1 w-full px-4 py-4 pb-20 overflow-y-auto" : "flex-1 max-w-7xl w-full mx-auto px-4 md:px-8 py-8"}>
        {training && <div className="mb-4 flex items-center justify-between gap-3 rounded-xl bg-amber-50 p-3 text-sm">
          <span>Training session. Use presets for simulated results. Sign in to screen patient photos or use AI guidance.</span>
          <button type="button" className="shrink-0 font-bold underline" onClick={onLogout}>Exit training</button>
        </div>}
        
        {/* NEW SCREENING WORKFLOW TAB */}
        {activeTab === "new" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            
            {/* LATERLEFT SIDE: Form and photo input settings (ColSpan 7) */}
            <fieldset disabled={isProcessing} className="min-w-0 lg:col-span-7 space-y-8">
              
              <div className="bg-white/70 backdrop-blur-md p-6 border border-[#E7B8C8]/60 shadow-[0_8px_30px_rgba(177,69,110,0.02)] space-y-6 rounded-2xl transition-all duration-300 hover:shadow-[0_12px_40px_rgba(177,69,110,0.04)]">
                
                <h2 className="font-sans font-bold text-xs uppercase tracking-wider text-slate-700 pb-3 flex items-center gap-2.5 border-b border-slate-100">
                  <span className="flex h-6 w-6 bg-clinical-blue/10 text-clinical-blue text-[11px] font-mono font-bold items-center justify-center rounded-lg">01</span>
                  Patient Identification Records
                </h2>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="patientId" className="block text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-1.5 font-sans">
                      {t("patient_id")}
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        id="patientId" maxLength={128} value={patientId}
                        onChange={(e) => setPatientId(e.target.value)}
                        placeholder="RD-1928"
                        className="w-full px-3.5 py-3 bg-[#FFFDFC]/40 backdrop-blur-xs border border-[#E7B8C8]/50 focus:border-clinical-blue focus:ring-2 focus:ring-clinical-blue/15 text-[#202020] text-xs font-sans font-semibold rounded-xl outline-none transition-all shadow-inner-xs focus:shadow-[0_0_12px_rgba(177,69,110,0.12)] placeholder:text-slate-400"
                      />
                      <button
                        type="button"
                        onClick={() => setPatientId(generatePatientId())}
                        className="px-4.5 bg-clinical-blue/10 text-clinical-blue hover:bg-clinical-blue hover:text-white rounded-xl border border-clinical-blue/20 text-xs font-bold uppercase transition-colors cursor-pointer shrink-0 shadow-xs active:scale-95 duration-150"
                        title="Re-roll Patient Code"
                      >
                        Roll
                      </button>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="patientAge" className="block text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-1.5 font-sans">
                      {t("patient_age")}
                    </label>
                    <input
                      type="number"
                      id="patientAge" value={patientAge}
                      onChange={(e) => setPatientAge(e.target.value === "" ? "" : Number(e.target.value))}
                      placeholder="e.g. 28"
                      min="0"
                      max="120"
                      className="w-full px-3.5 py-3 bg-[#FFFDFC]/40 backdrop-blur-xs border border-[#E7B8C8]/50 focus:border-clinical-blue focus:ring-2 focus:ring-clinical-blue/15 text-[#202020] text-xs font-sans font-semibold rounded-xl outline-none transition-all shadow-inner-xs focus:shadow-[0_0_12px_rgba(177,69,110,0.12)] placeholder:text-slate-400"
                    />
                  </div>

                  <div>
                    <label htmlFor="patientGender" className="block text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-1.5 font-sans">
                      {t("patient_gender")}
                    </label>
                    <select
                      id="patientGender" value={patientGender}
                      onChange={(e) => setPatientGender(e.target.value as any)}
                      className="w-full px-3.5 py-3 bg-[#FFFDFC]/40 backdrop-blur-xs border border-[#E7B8C8]/50 focus:border-clinical-blue focus:ring-2 focus:ring-clinical-blue/15 text-[#202020] text-xs font-sans font-semibold rounded-xl outline-none transition-all shadow-inner-xs focus:shadow-[0_0_12px_rgba(177,69,110,0.12)] placeholder:text-slate-400 cursor-pointer"
                    >
                      <option value="">-- Choose Gender --</option>
                      <option value="Male">{t("gender_male")}</option>
                      <option value="Female">{t("gender_female")}</option>
                      <option value="Other">{t("gender_other")}</option>
                    </select>
                  </div>

                  <div className="sm:col-span-2">
                    <label htmlFor="notes" className="block text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-1.5 font-sans">
                      {t("notes")}
                    </label>
                    <textarea
                      id="notes" maxLength={2000} value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Add visible nutritional symptoms, pregnancy details, or complaints..."
                      rows={2}
                      className="w-full px-3.5 py-3 bg-[#FFFDFC]/40 backdrop-blur-xs border border-[#E7B8C8]/50 focus:border-clinical-blue focus:ring-2 focus:ring-clinical-blue/15 text-[#202020] text-xs font-sans font-semibold rounded-xl outline-none transition-all shadow-inner-xs focus:shadow-[0_0_12px_rgba(177,69,110,0.12)] placeholder:text-slate-400"
                    />
                  </div>
                </div>

              </div>

              {/* Photo Acquisition Interface */}
              <div className="bg-white p-6 border border-slate-100 shadow-[0_8px_30px_rgba(10,92,153,0.04)] space-y-6 rounded-2xl">
                
                <h2 className="font-sans font-bold text-xs uppercase tracking-wider text-slate-700 pb-3 flex items-center gap-2.5 border-b border-slate-100">
                  <span className="flex h-6 w-6 bg-clinical-blue/10 text-clinical-blue text-[11px] font-mono font-bold items-center justify-center rounded-lg">02</span>
                  Eyelid Photo Acquisition
                </h2>

                {/* Switch Source Options grouped by Capture vs Simulation */}
                <div className="space-y-4">
                  
                  {/* Live Frontline Capture */}
                  <div className="space-y-2">
                    <span className="text-[10px] font-bold text-clinical-navy uppercase tracking-wider block font-sans">
                      Live Patient Capture (Recommended)
                    </span>
                    <div className="bg-slate-50 p-1 border border-slate-200/60 rounded-xl grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => selectPhotoSource("camera")}
                        className={`py-2 px-3 text-[10px] font-sans font-bold uppercase rounded-lg transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                          selectedPhotoSource === "camera" 
                            ? "bg-clinical-blue text-white shadow-xs" 
                            : "text-slate-600 hover:text-slate-900 hover:bg-slate-200/50"
                        }`}
                      >
                        <Camera className="h-3.5 w-3.5" />
                        <span>Live Camera Scan</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => selectPhotoSource("upload")}
                        className={`py-2 px-3 text-[10px] font-sans font-bold uppercase rounded-lg transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                          selectedPhotoSource === "upload" 
                            ? "bg-clinical-blue text-white shadow-xs" 
                            : "text-slate-600 hover:text-slate-900 hover:bg-slate-200/50"
                        }`}
                      >
                        <FileImage className="h-3.5 w-3.5" />
                        <span>Upload Gallery Photo</span>
                      </button>
                    </div>
                  </div>

                  {/* Simulated Presets for training */}
                  {training && <div className="space-y-2 pt-1">
                    <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block font-sans">
                      ASHA Training & Screening Simulators
                    </span>
                    <div className="bg-slate-50 p-1 border border-slate-200/60 rounded-xl grid grid-cols-3 gap-1">
                      <button
                        type="button"
                        onClick={() => selectPhotoSource("preset_healthy")}
                        className={`py-2 text-[9px] font-sans font-bold uppercase rounded-lg transition-all cursor-pointer ${
                          selectedPhotoSource === "preset_healthy" 
                            ? "bg-slate-800 text-white shadow-xs" 
                            : "text-slate-500 hover:text-slate-800 hover:bg-slate-200/30"
                        }`}
                      >
                        Sim Healthy
                      </button>
                      <button
                        type="button"
                        onClick={() => selectPhotoSource("preset_moderate")}
                        className={`py-2 text-[9px] font-sans font-bold uppercase rounded-lg transition-all cursor-pointer ${
                          selectedPhotoSource === "preset_moderate" 
                            ? "bg-amber-600 text-white shadow-xs" 
                            : "text-slate-500 hover:text-amber-600 hover:bg-slate-200/30"
                        }`}
                      >
                        Sim Moderate
                      </button>
                      <button
                        type="button"
                        onClick={() => selectPhotoSource("preset_pale")}
                        className={`py-2 text-[9px] font-sans font-bold uppercase rounded-lg transition-all cursor-pointer ${
                          selectedPhotoSource === "preset_pale" 
                            ? "bg-red-600 text-white shadow-xs" 
                            : "text-slate-500 hover:text-red-600 hover:bg-slate-200/30"
                        }`}
                      >
                        Sim Pale
                      </button>
                    </div>
                  </div>}

                </div>

                {/* Preset Information displays */}
                {selectedPhotoSource === "preset_healthy" && (
                  <div className="bg-emerald-50/50 text-emerald-950 p-4 rounded-xl border border-emerald-100 flex items-start gap-3.5">
                    <CheckCircle className="h-5 w-5 text-emerald-600 mt-0.5 shrink-0" />
                    <div className="text-xs font-sans space-y-1">
                      <p className="font-bold uppercase tracking-wider text-[10px] text-emerald-800 font-sans">Normal Eyelid Preset Activated</p>
                      <p className="text-emerald-700 leading-relaxed font-medium">
                        This preset opens a simulated low-risk result for practice.
                      </p>
                    </div>
                  </div>
                )}

                {selectedPhotoSource === "preset_moderate" && (
                  <div className="bg-amber-50/50 text-amber-950 p-4 rounded-xl border border-amber-100 flex items-start gap-3.5">
                    <AlertTriangle className="h-5 w-5 text-amber-500 mt-0.5 shrink-0" />
                    <div className="text-xs font-sans space-y-1">
                      <p className="font-bold uppercase tracking-wider text-[10px] text-amber-800 font-sans">Moderate Case Preset Activated</p>
                      <p className="text-amber-700 leading-relaxed font-medium">
                        This simulates an intermediate case with moderately pale eyelid conjunctiva. Tapping <b>"Analyze Eyelid"</b> yields a moderate risk evaluation.
                      </p>
                    </div>
                  </div>
                )}

                {selectedPhotoSource === "preset_pale" && (
                  <div className="bg-red-50/50 text-red-950 p-4 rounded-xl border border-red-100 flex items-start gap-3.5">
                    <AlertTriangle className="h-5 w-5 text-red-600 mt-0.5 shrink-0" />
                    <div className="text-xs font-sans space-y-1">
                      <p className="font-bold uppercase tracking-wider text-[10px] text-red-800 font-sans">Pallor Case Preset Activated</p>
                      <p className="text-red-700 leading-relaxed font-medium">
                        This simulates an anaemic case with pale eyelid indicators. Tapping <b>"Analyze Eyelid"</b> yields high‑risk referrals to guide critical PHC follow-ups.
                      </p>
                    </div>
                  </div>
                )}

                {/* ADVANCED BIO-OPTICAL DIAGNOSTIC WORKSPACE */}
                <div className="bg-[#0b0f19] border border-slate-800 rounded-2xl overflow-hidden p-4 relative shadow-[0_20px_50px_rgba(10,92,153,0.15)] space-y-4">
                  {/* TOP TELEMETRY BEZEL */}
                  <div className="flex items-center justify-between border-b border-slate-800/80 pb-2 text-[9px] font-mono tracking-wider text-slate-400">
                    <div className="flex items-center gap-1.5">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-ping"></span>
                      <span className="text-emerald-400 font-bold uppercase">
                        {selectedPhotoSource.startsWith("preset") ? "TRAINING_SIMULATOR_ACTIVE" : "LIVE_CAPTURE_ACTIVE"}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span>REF: {patientId || "RD-MOCK"}</span>
                      <span className="text-slate-600">|</span>
                      <span className="text-amber-400 font-bold">{selectedPhotoSource.toUpperCase()}</span>
                    </div>
                  </div>

                  {/* MAIN VIEWPORT FRAME WITH SCI-FI HUD METERS */}
                  <div className="relative aspect-video max-w-sm mx-auto bg-black border border-slate-900 rounded-xl overflow-hidden shadow-2xl flex items-center justify-center">
                    {/* 1. Camera live stream rendering */}
                    {selectedPhotoSource === "camera" && (
                      cameraError ? (
                        <div className="text-red-400 p-4 text-center text-xs font-mono font-semibold max-w-xs leading-normal">
                          [!] CAMERA_LINK_ERROR: {cameraError}
                          <div className="text-slate-500 text-[10px] mt-1 font-sans">Grant camera access in browser permissions or check hardware link.</div>
                        </div>
                      ) : (
                        <video
                          ref={videoRef}
                          autoPlay
                          playsInline
                          className="w-full h-full object-cover transform scale-x-[-1]"
                        />
                      )
                    )}

                    {/* 2. Upload photo rendering */}
                    {selectedPhotoSource === "upload" && (
                      customPhotoBase64 ? (
                        <img
                          src={customPhotoBase64}
                          alt="Uploaded patient eyelid preview"
                          className="w-full h-full object-cover"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <div className="text-center p-6 flex flex-col items-center justify-center space-y-3 text-slate-400">
                          <div className="p-3 bg-slate-900 rounded-2xl border border-slate-800 animate-pulse">
                            <FileImage className="h-8 w-8 text-clinical-blue" />
                          </div>
                          <span className="text-[10px] font-mono uppercase text-slate-500 tracking-widest font-bold">
                            WAITING_FOR_IMAGE_STREAM
                          </span>
                        </div>
                      )
                    )}

                    {/* 3. Preset vector eye simulator rendering */}
                    {selectedPhotoSource.startsWith("preset") && (() => {
                      const tel = selectedPhotoSource === "preset_healthy" ? {
                        pallor: "L-0.08 (NORMAL)",
                        capillary: "86% (OPTIMAL)",
                        estHemoglobin: "14.1 g/dL",
                        estHemoglobinColor: "text-emerald-400",
                        capillaryColor: "#D62828",
                        gradientId: "healthy-cap-grad"
                      } : selectedPhotoSource === "preset_moderate" ? {
                        pallor: "L-0.45 (MODERATE)",
                        capillary: "51% (REDUCED)",
                        estHemoglobin: "10.4 g/dL",
                        estHemoglobinColor: "text-amber-400",
                        capillaryColor: "#F2735C",
                        gradientId: "moderate-cap-grad"
                      } : {
                        pallor: "L-0.89 (CRITICAL)",
                        capillary: "18% (DEPLETED)",
                        estHemoglobin: "7.1 g/dL",
                        estHemoglobinColor: "text-rose-500",
                        capillaryColor: "#E7B8C8",
                        gradientId: "pale-cap-grad"
                      };

                      return (
                        <svg viewBox="0 0 400 200" className="w-full h-full bg-slate-950/40">
                          <defs>
                            <radialGradient id="iris-glow-inner" cx="50%" cy="50%" r="50%">
                              <stop offset="0%" stopColor="#2563eb" />
                              <stop offset="50%" stopColor="#1e3a8a" />
                              <stop offset="100%" stopColor="#030712" />
                            </radialGradient>
                            
                            <linearGradient id="healthy-cap-grad" x1="0%" y1="0%" x2="0%" y2="100%">
                              <stop offset="0%" stopColor="#B1456E" />
                              <stop offset="100%" stopColor="#800020" />
                            </linearGradient>
                            <linearGradient id="moderate-cap-grad" x1="0%" y1="0%" x2="0%" y2="100%">
                              <stop offset="0%" stopColor="#E8A33D" />
                              <stop offset="100%" stopColor="#B45309" />
                            </linearGradient>
                            <linearGradient id="pale-cap-grad" x1="0%" y1="0%" x2="0%" y2="100%">
                              <stop offset="0%" stopColor="#FFE4E6" />
                              <stop offset="100%" stopColor="#FDA4AF" />
                            </linearGradient>
                          </defs>

                          {/* SCLERA (Outer eye background shape) */}
                          <path 
                            d="M 50 100 C 110 30, 290 30, 350 100 C 290 170, 110 170, 50 100 Z" 
                            fill="#F8FAFC" 
                            stroke="#334155" 
                            strokeWidth="2" 
                          />

                          {/* DELICATE SCLERA CAPILLARIES */}
                          <path d="M 65 100 Q 95 90 115 95 M 80 115 Q 105 105 120 100 M 85 85 Q 110 90 125 95" stroke={tel.capillaryColor} strokeWidth="1" opacity={selectedPhotoSource === "preset_pale" ? "0.15" : "0.45"} fill="none" />
                          <path d="M 335 100 Q 305 90 285 95 M 320 115 Q 295 105 280 100 M 315 85 Q 290 90 275 95" stroke={tel.capillaryColor} strokeWidth="1" opacity={selectedPhotoSource === "preset_pale" ? "0.15" : "0.45"} fill="none" />

                          {/* IRIS */}
                          <circle cx="200" cy="100" r="54" fill="url(#iris-glow-inner)" stroke="#475569" strokeWidth="1.5" />
                          
                          {/* PUPIL */}
                          <circle cx="200" cy="100" r="26" fill="#020617" />
                          
                          {/* GLINT REFLEX */}
                          <circle cx="186" cy="86" r="6" fill="#FFFFFF" opacity="0.85" />
                          <circle cx="180" cy="92" r="2.5" fill="#FFFFFF" opacity="0.5" />

                          {/* LOWER EYELID CONJUNCTIVA FOLD */}
                          <path 
                            d="M 100 144 C 150 172, 250 172, 300 144 C 250 155, 150 155, 100 144 Z" 
                            fill={`url(#${tel.gradientId})`} 
                            stroke="#334155" 
                            strokeWidth="1" 
                          />
                          
                          {/* CAPILLARY BED DETAIL LINES */}
                          <path d="M 120 148 Q 150 156 185 151" stroke="#FFFFFF" strokeWidth="0.8" opacity="0.35" fill="none" />
                          <path d="M 215 150 Q 250 157 280 149" stroke="#FFFFFF" strokeWidth="0.8" opacity="0.35" fill="none" />
                          <path d="M 155 151 Q 200 162 245 152" stroke={selectedPhotoSource === "preset_healthy" ? "#FF8A8A" : "#FDA4AF"} strokeWidth="1.2" opacity="0.45" fill="none" />
                        </svg>
                      );
                    })()}

                    {/* GLOBAL HUD OVERLAYS */}
                    {selectedPhotoSource.startsWith("preset") && (
                      <div className="absolute inset-0 pointer-events-none p-3 flex flex-col justify-between z-10">
                        {/* 1. Animated Horizontal Scan Laser */}
                        <div className="absolute inset-x-0 h-0.5 bg-gradient-to-r from-transparent via-clinical-blue to-transparent shadow-[0_0_12px_#B1456E] animate-scan-line pointer-events-none"></div>

                        {/* 2. Advanced Diagnostic Rotating Target Reticle */}
                        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-32 h-32 flex items-center justify-center">
                          {/* Concentric Biometric Pulse Rings */}
                          <div className="absolute inset-0 border border-dashed border-[#B1456E]/40 rounded-full animate-spin-clockwise"></div>
                          <div className="absolute w-[85%] h-[85%] border border-dotted border-[#D6B36A]/50 rounded-full animate-spin-counter"></div>
                          <div className="absolute w-[110%] h-[110%] border border-[#E7B8C8]/15 rounded-full animate-pulse-ring"></div>
                          <div className="absolute w-4 h-4 border border-white/40 rounded-full flex items-center justify-center bg-black/20">
                            <div className="h-1.5 w-1.5 rounded-full bg-[#B1456E] shadow-[0_0_6px_#B1456E] animate-ping"></div>
                          </div>
                        </div>

                        {/* 3. Glowing Corner Focus Brackets */}
                        <div className="absolute top-3 left-3 w-5 h-5 border-t-4 border-l-4 border-clinical-blue rounded-tl-lg shadow-[0_0_8px_rgba(177,69,110,0.5)]"></div>
                        <div className="absolute top-3 right-3 w-5 h-5 border-t-4 border-r-4 border-clinical-blue rounded-tr-lg shadow-[0_0_8px_rgba(177,69,110,0.5)]"></div>
                        <div className="absolute bottom-3 left-3 w-5 h-5 border-b-4 border-l-4 border-clinical-blue rounded-bl-lg shadow-[0_0_8px_rgba(177,69,110,0.5)]"></div>
                        <div className="absolute bottom-3 right-3 w-5 h-5 border-b-4 border-r-4 border-clinical-blue rounded-br-lg shadow-[0_0_8px_rgba(177,69,110,0.5)]"></div>

                        {/* 3b. Left & Right Focal Depth Scale Meters */}
                        <div className="absolute left-3 top-1/2 -translate-y-1/2 flex flex-col gap-1 items-end">
                          <span className="h-0.5 w-3 bg-[#E7B8C8]/60"></span>
                          <span className="h-0.5 w-1.5 bg-[#E7B8C8]/60"></span>
                          <span className="h-0.5 w-2.5 bg-[#D6B36A] animate-pulse"></span>
                          <span className="h-0.5 w-1.5 bg-[#E7B8C8]/60"></span>
                          <span className="h-0.5 w-3 bg-[#E7B8C8]/60"></span>
                          <span className="text-[5.5px] font-mono text-[#D6B36A] font-bold mt-1 scale-75 origin-right uppercase">F-Dpth</span>
                        </div>
                        <div className="absolute right-3 top-1/2 -translate-y-1/2 flex flex-col gap-1 items-start">
                          <span className="h-0.5 w-3 bg-[#E7B8C8]/60"></span>
                          <span className="h-0.5 w-1.5 bg-[#E7B8C8]/60"></span>
                          <span className="h-0.5 w-2.5 bg-[#D6B36A] animate-pulse"></span>
                          <span className="h-0.5 w-1.5 bg-[#E7B8C8]/60"></span>
                          <span className="h-0.5 w-3 bg-[#E7B8C8]/60"></span>
                          <span className="text-[5.5px] font-mono text-[#D6B36A] font-bold mt-1 scale-75 origin-left uppercase">91.4%</span>
                        </div>

                        {/* 4. Sleek Telemetry HUD Panels */}
                        <div className="flex justify-between items-end h-full w-full pointer-events-none select-none">
                          <div className="bg-black/85 px-2.5 py-1.5 rounded-lg border border-slate-800 text-[7.5px] font-mono text-slate-300 leading-normal backdrop-blur-xs flex flex-col gap-0.5 shadow-md">
                            <span className="text-[#D6B36A] uppercase font-extrabold text-[6.5px] tracking-wider">Sensors Link</span>
                            <div className="flex items-center gap-1">
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                              <span>PALLOR_EST: {
                                selectedPhotoSource === "preset_healthy" ? "L-0.08" :
                                selectedPhotoSource === "preset_moderate" ? "L-0.45" :
                                selectedPhotoSource === "preset_pale" ? "L-0.89" : "REALTIME"
                              }</span>
                            </div>
                            <div>CAPILLARY: {
                              selectedPhotoSource === "preset_healthy" ? "86% [OK]" :
                              selectedPhotoSource === "preset_moderate" ? "51% [WARN]" :
                              selectedPhotoSource === "preset_pale" ? "18% [LOW]" : "SCANNING"
                            }</div>
                          </div>

                          <div className="bg-black/85 px-2.5 py-1.5 rounded-lg border border-slate-800 text-[7.5px] font-mono text-right text-slate-300 leading-normal backdrop-blur-xs flex flex-col gap-0.5 shadow-md">
                            <span className="text-[#E7B8C8] uppercase font-extrabold text-[6.5px] tracking-wider">Hemoglobin Ref</span>
                            <div className={`font-bold ${
                              selectedPhotoSource === "preset_healthy" ? "text-emerald-400" :
                              selectedPhotoSource === "preset_moderate" ? "text-amber-400" :
                              selectedPhotoSource === "preset_pale" ? "text-rose-500" : "text-amber-300"
                            }`}>
                              {
                                selectedPhotoSource === "preset_healthy" ? "14.1 g/dL" :
                                selectedPhotoSource === "preset_moderate" ? "10.4 g/dL" :
                                selectedPhotoSource === "preset_pale" ? "7.1 g/dL" : "CALIBRATING"
                              }
                            </div>
                            <div className="text-slate-500">LOCK: SECURED</div>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* BOTTOM ACTION BUTTONS */}
                  {selectedPhotoSource === "camera" && (
                    <div className="flex justify-center border-t border-slate-800/60 pt-3">
                      <button
                        type="button"
                        onClick={handleCapturePhoto}
                        className="bg-clinical-blue hover:bg-clinical-blue/90 text-white border border-clinical-blue/20 px-5 py-2.5 text-[10px] font-sans font-bold uppercase tracking-wider rounded-xl transition-all cursor-pointer shadow-md flex items-center gap-2"
                      >
                        <Camera className="h-4 w-4" />
                        <span>Capture Frame</span>
                      </button>
                    </div>
                  )}

                  {selectedPhotoSource === "upload" && (
                    <div className="space-y-4 pt-1">
                      {!customPhotoBase64 ? (
                        <div className="border border-dashed border-slate-800 hover:border-clinical-blue rounded-xl p-8 text-center transition-colors bg-slate-950/20">
                          <input
                            type="file"
                            accept="image/*"
                            id="eyelid-file-picker"
                            onChange={handlePhotoUpload}
                            className="hidden"
                          />
                          <label
                            htmlFor="eyelid-file-picker"
                            className="cursor-pointer flex flex-col items-center justify-center space-y-3 text-slate-400 hover:text-zinc-200"
                          >
                            <FileImage className="h-10 w-10 text-slate-600 animate-pulse" />
                            <span className="text-xs font-sans font-bold uppercase tracking-wider block px-2 text-slate-300">
                              Upload Gallery Photograph
                            </span>
                            <span className="text-[9px] font-mono text-slate-600">
                              SUPPORTS: JPEG / PNG / WEBP
                            </span>
                          </label>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between p-3.5 bg-slate-900 border border-slate-800 rounded-xl max-w-sm mx-auto">
                          <div className="flex items-center gap-2">
                            <CheckCircle className="h-4 w-4 text-emerald-400" />
                            <span className="text-[10px] font-mono text-zinc-300 truncate max-w-[150px]">{customPhotoName}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setCustomPhotoBase64(null);
                              setCustomPhotoName("");
                            }}
                            className="text-slate-500 hover:text-rose-400 text-[9px] uppercase font-mono font-bold"
                          >
                            [ Clear ]
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {customPhotoBase64 && selectedPhotoSource !== "preset_healthy" && selectedPhotoSource !== "preset_moderate" && selectedPhotoSource !== "preset_pale" && (
                    <div className="text-center p-3.5 bg-emerald-950/20 border border-dashed border-emerald-800 max-w-xs mx-auto rounded-xl">
                      <p className="text-[10px] font-sans font-bold uppercase text-emerald-400 flex items-center justify-center gap-1.5">
                        <Check className="h-4 w-4 text-emerald-400" /> Frame Captured Successfully
                      </p>
                      <img
                        src={customPhotoBase64}
                        alt="Captured preview thumbnail"
                        className="mt-2.5 h-20 mx-auto rounded-lg border border-slate-800 object-cover"
                        referrerPolicy="no-referrer"
                      />
                    </div>
                  )}
                </div>

                <canvas ref={canvasRef} className="hidden" />

                {/* ACTION TRIGGER: RUN AI SCREENING */}
                <div className="pt-4 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={handleExecuteScreening}
                    disabled={
                      isProcessing ||
                      ((selectedPhotoSource === "camera" || selectedPhotoSource === "upload") && !customPhotoBase64)
                    }
                    className={`w-full py-3.5 rounded-xl text-xs font-bold uppercase tracking-wider transition-all flex items-center justify-center gap-2 cursor-pointer shadow-xs ${
                      isProcessing 
                        ? "bg-slate-100 text-slate-400 cursor-not-allowed"
                        : (selectedPhotoSource === "camera" || selectedPhotoSource === "upload") && !customPhotoBase64
                        ? "bg-slate-100 text-slate-400 cursor-not-allowed border border-slate-200"
                        : "bg-clinical-blue hover:bg-clinical-blue/95 text-white active:scale-[0.98]"
                    }`}
                  >
                    {isProcessing ? (
                      <>
                        <div className="h-4 w-4 border-2 border-slate-400 border-t-slate-800 rounded-full animate-spin"></div>
                        <span>Processing Screening...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="h-4 w-4 text-amber-300" />
                        <span>Screen Eyelid with Rakta Drishti AI</span>
                      </>
                    )}
                  </button>
                  {((selectedPhotoSource === "camera" || selectedPhotoSource === "upload") && !customPhotoBase64) && (
                    <p className="text-[10px] text-slate-400 text-center mt-2.5 font-sans">
                      * Please capture a frame or upload an image to enable AI analysis.
                    </p>
                  )}
                </div>

              </div>
            </fieldset>

            {/* LATERRIGHT SIDE: Classification outcome (ColSpan 5) */}
            <div className="lg:col-span-5 space-y-6">
              
              <div className="bg-white border border-slate-100 p-6 shadow-[0_8px_30px_rgba(10,92,153,0.04)] min-h-[400px] flex flex-col justify-between rounded-2xl">
                
                <div>
                  <h2 className="font-sans font-bold text-xs uppercase tracking-wider text-slate-700 pb-3 flex items-center gap-2.5 border-b border-slate-100">
                    <span className="flex h-6 w-6 bg-clinical-blue/10 text-clinical-blue text-[11px] font-mono font-bold items-center justify-center rounded-lg">03</span>
                    {training ? t("training_result") : t("assessment_label")}
                  </h2>

                  {notice && <p role="alert" className="my-4 text-sm font-semibold">{notice}</p>}
                  {!notice && !screeningResult && !isProcessing && (
                    <div className="flex flex-col items-center justify-center py-20 text-slate-400 text-center">
                      <HelpCircle className="h-12 w-12 text-slate-300 stroke-1.5" />
                      <p className="font-sans font-bold text-xs text-slate-700 uppercase tracking-wider mt-4">{t("awaiting_photo")}</p>
                      <p className="text-[11px] text-slate-400 max-w-xs mt-2 leading-relaxed font-sans">
                        Patient parameters set. Select or capture a lower eyelid photograph and tap "Screen Eyelid with Rakta Drishti AI" to initiate risk prediction.
                      </p>
                    </div>
                  )}

                  {isProcessing && (
                    <div className="flex flex-col items-center justify-center py-24 text-center space-y-4">
                      <div className="relative">
                        <div className="h-12 w-12 border-3 border-slate-100 border-t-clinical-blue rounded-full animate-spin"></div>
                        <div className="absolute inset-0 flex items-center justify-center">
                          <Heart className="h-4 w-4 text-red-500 fill-red-500 animate-pulse" />
                        </div>
                      </div>
                      <p className="text-[11px] font-mono font-semibold text-slate-600 uppercase tracking-wider">{processingStatus}</p>
                      <p className="text-[10px] text-slate-400 max-w-xs leading-relaxed font-sans">
                        Please wait for the screening to finish.
                      </p>
                    </div>
                  )}

                  {screeningResult && (
                    <div className="mt-5 space-y-5">
                      
                      {/* VOICE INTELLIGENCE READOUT BAR */}
                      <div id="voice-intelligence-result-bar" className="bg-slate-900 text-white p-3 border-2 border-black flex justify-between items-center gap-3">
                        <div className="flex items-center gap-2">
                          <Volume2 className="h-4 w-4 text-yellow-400 shrink-0 animate-pulse" />
                          <span className="text-[10px] font-mono tracking-wider font-extrabold text-slate-200">
                            🗣️ {selectedLang === "en" ? "LISTEN TO PATIENT REPORT" : "मरीज की रिपोर्ट सुनें"}
                          </span>
                        </div>
                        <button
                          id="btn-speak-result-report"
                          onClick={() => {
                            const risk = screeningResult.anaemia_risk_category;
                            const riskLabel = t(risk === "moderate" ? "moderate" : risk);

                            const voiceScripts: Record<string, string> = {
                              en: `Patient screening results: Eyelid tissue color was labeled ${screeningResult.conjunctiva_color || "Observed Color"}. The preliminary risk category is ${riskLabel}. Recommendation: ${screeningResult.recommendation || "Follow up immediately"}.`,
                              hi: `मरीज का स्क्रीनिंग परिणाम आ गया है। उनकी पलक का रंग ${screeningResult.conjunctiva_color || "देखा गया रंग"} है। एनीमिया का प्रारंभिक जोखिम स्तर ${riskLabel} है। सुझाई गई आशा कार्य योजना है: ${screeningResult.recommendation || "डॉक्टर से मिलें"}।`,
                              bn: `রোগীর স্ক্রীনিং ফলাফল পাওয়া গেছে। চোখের ভেতরের পাতার রঞ্জকটি ছিল ${screeningResult.conjunctiva_color || "সংগৃহীত রং"}। প্রাথমিক রক্তাল্পতার ঝুঁকি হলো ${riskLabel}। পরামর্শ হলো: ${screeningResult.recommendation || "অবিলম্বে যোগাযোগ করুন"}।`,
                              te: `రోగి స్క్రీనింగ్ ఫలితం వచ్చేసింది. కంటి రెప్ప పొర రంగు ${screeningResult.conjunctiva_color || "కంటి రెప్ప"} గా గుర్తించబడింది. రక్తహీనత ప్రమాద స్థాయి ${riskLabel}. సలహా: ${screeningResult.recommendation || "డాక్టర్ ని కలవండి"}.`,
                              mr: `रुग्णाचा तपासणी निकाल आला आहे. त्यांच्या डोळ्याच्या पापणीचा रंग ${screeningResult.conjunctiva_color || "पापणी"} आहे. ॲनिमियाचा धोका ${riskLabel} आहे. पुढील सल्ला: ${screeningResult.recommendation || "आरोग्य केंद्र गाठा"}।`,
                              ta: `நோயாளியின் பரிசோதனை முடிவு வந்துள்ளது. கண் இமையின் நிறம் ${screeningResult.conjunctiva_color || "கண் இமை"} ஆகும். இரத்த சோகையின் அளவு ${riskLabel} ஆகும். ஆஷா பணியாளரின் பரிந்துரை: ${screeningResult.recommendation || "மருத்துவரை அணுகவும்"}.`,
                              gu: `દર્દીનું સ્ક્રિનિંગ પરિણામ આવી ગયું છે. તેમની આંખની પાંપણનો રંગ ${screeningResult.conjunctiva_color || "પાંપણ નો રંગ"} મળ્યો છે. એનિમિયાનું જોખમ ${riskLabel} છે. આગળની સલાહ: ${screeningResult.recommendation || "હોસ્પિટલ પર જાઓ"}।`,
                              kn: `ರೋಗಿಯ ಸ್ಕ್ರೀನಿಂಗ್ ವರದಿ ಬಂದಿದೆ. ಕಣ್ಣಿನ ರೆಪ್ಪೆಯ ಕೆಳಗಿನ ಬಣ್ಣ ${screeningResult.conjunctiva_color || "ರೆಪ್ಪೆಯ ಬಣ್ಣ"} ಆಗಿದೆ. ಕೊರತೆ ಅಪಾಯದ ಮಟ್ಟ ${riskLabel}. ಸಲಹೆ: ${screeningResult.recommendation || "ಆರೋಗ್ಯ ಕೇಂದ್ರಕ್ಕೆ ಭೇಟಿ ನೀಡಿ"}.`,
                              ml: `രോഗിയുടെ സ്ക്രീനിംഗ് ഫലം ലഭ്യമായിട്ടുണ്ട്. കൺപോളയുടെ നിറം ${screeningResult.conjunctiva_color || "കൺപോളയുടെ നിറം"} ആണ്. വിളർച്ചയുടെ സാദ്ധ്യത ${riskLabel} ആണ്. നിർദ്ദേശം: ${screeningResult.recommendation || "ഡോക്ടറെ കാണുക"}.`,
                              or: `ରୋଗୀଙ୍କ ସ୍କ୍ରିନିଂ ଫଳାଫଳ ଆସିଯାଇଛି । ଆଖି ପତାର ରଙ୍ଗ ${screeningResult.conjunctiva_color || "ଆଖି ପତା"} ଅଟେ । ଆନିମିଆର ବିପଦ ${riskLabel} ଅଛି । ପରାମର୍ଶ ହେଲା: ${screeningResult.recommendation || "ଡାକ୍ତರୀ ନିର୍ଦ୍ଦେଶ"}।`,
                              pa: `ਮਰੀਜ਼ ਦਾ ਸਕ੍ਰੀਨਿੰਗ ਨਤੀਜਾ ਆ ਗਿਆ ਹੈ। ਉਹਨਾਂ ਦੀ ਪਲਕ ਦਾ ਰੰਗ ${screeningResult.conjunctiva_color || "ਦੇਖਿਆ ਗਿਆ"} ਹੈ। ਐਨੀਮੀਆ ਦਾ ਜੋਖਮ ਪੱਧਰ ${riskLabel} ਹੈ। ਸੁਝਾਈ ਗਈ ਸਲਾਹ ਹੈ: ${screeningResult.recommendation || "ਤੁਰੰਤ ਚੈੱਕਅੱਪ ਕਰਵਾਓ"}।`,
                              as: `ৰোগীৰ স্ক্ৰীনিং ফলাফল পোৱা গৈছে। চকুৰ পতাৰ ৰং ${screeningResult.conjunctiva_color || "চকুৰ পতা"} হিচাপে চিনাক্ত হৈছে। ৰক্তহীনতাৰ আশংকা ${riskLabel}। পৰামৰ্শ হৈছে: ${screeningResult.recommendation || "পৰামৰ্শ গ্ৰহণ কৰক"}।`
                            };
                            const text = voiceScripts[selectedLang] || voiceScripts["en"];
                            speakText(text, null, true);
                          }}
                          className={`px-3 py-1 font-sans uppercase text-[10px] font-bold border border-white rounded-lg cursor-pointer transition-all ${
                            isSpeakingResult ? "bg-red-600 text-white animate-pulse" : "bg-black text-emerald-400 hover:bg-white hover:text-black"
                          }`}
                        >
                          {isSpeakingResult ? "▶️ STOP PLAYBACK" : "🔊 LISTEN TO REPORT"}
                        </button>
                      </div>

                      {/* COLOR CLASSIFICATION BLOCK */}
                      <div className={`p-5 rounded-2xl bg-[#FFFDFC] border border-[#E7B8C8]/40 text-slate-800 shadow-[0_8px_30px_rgba(177,69,110,0.06)] relative overflow-hidden transition-all duration-300 ${
                        screeningResult.anaemia_risk_category === "high" 
                          ? "border-l-4 border-l-[#B1456E]" 
                          : screeningResult.anaemia_risk_category === "moderate"
                          ? "border-l-4 border-l-[#D6B36A]"
                          : "border-l-4 border-l-emerald-500"
                      }`}>
                        {/* Micro-glow subtle absolute circle */}
                        <div className={`absolute -top-12 -right-12 h-24 w-24 rounded-full blur-2xl opacity-15 pointer-events-none ${
                          screeningResult.anaemia_risk_category === "high" 
                            ? "bg-[#B1456E]" 
                            : screeningResult.anaemia_risk_category === "moderate"
                            ? "bg-[#D6B36A]"
                            : "bg-emerald-500"
                        }`} />

                        <div className="flex justify-between items-center mb-3 relative z-10">
                          <span className="text-[9px] font-sans font-bold uppercase tracking-wider text-slate-400">
                            Risk Assessment Category
                          </span>
                          <span className={`px-2.5 py-0.5 text-[9px] font-sans font-extrabold uppercase border rounded-md ${
                            screeningResult.anaemia_risk_category === "high"
                              ? "bg-[#B1456E]/10 text-[#B1456E] border-[#B1456E]/20"
                              : screeningResult.anaemia_risk_category === "moderate"
                              ? "bg-[#D6B36A]/10 text-[#D6B36A] border-[#D6B36A]/20"
                              : "bg-emerald-50 text-emerald-700 border-emerald-100"
                          }`}>
                            {screeningResult.anaemia_risk_category === "high" ? "High Risk 🔴" : screeningResult.anaemia_risk_category === "moderate" ? "Moderate Risk 🟡" : "Low Risk 🟢"}
                          </span>
                        </div>

                        <div className="mb-2 relative z-10">
                          <h3 className="font-sans font-bold text-base text-[#202020] leading-snug">
                            {screeningResult.anaemia_risk_category === "high" 
                              ? "Refer to local PHC immediately" 
                              : screeningResult.anaemia_risk_category === "moderate"
                              ? "Initiate nutritional counselling & monitor"
                              : "No immediate pallor indicators"}
                          </h3>
                        </div>

                        <div className="text-[10px] font-sans text-slate-600 leading-normal mt-3 pt-2.5 border-t border-slate-100/80 flex justify-between items-center relative z-10">
                          <span>
                            <b>Observed Eyelid:</b> <span className="text-slate-800 font-bold">{screeningResult.conjunctiva_color}</span>
                          </span>
                          <span className={`px-1.5 py-0.5 rounded text-[8px] font-mono font-bold ${
                            screeningResult.pallor_present ? "bg-rose-50 text-rose-600" : "bg-emerald-50 text-emerald-600"
                          }`}>
                            PALLOR: {screeningResult.pallor_present ? "VISIBLE" : "NEGATIVE"}
                          </span>
                        </div>
                      </div>

                      {/* HIGH RISK REGIONAL CONTEXT SIGNAGE */}
                      {screeningResult.anaemia_risk_category === "high" && (
                        <div className="bg-red-50 border border-red-100 text-red-900 p-5 rounded-2xl space-y-4">
                          <div className="flex items-center gap-2 border-b border-red-100 pb-2">
                            <AlertTriangle className="h-5 w-5 text-red-600 animate-pulse shrink-0" />
                            <span className="text-[10px] font-sans font-bold uppercase tracking-wider text-red-800 leading-none">
                              Immediate PHC Referral / क्षेत्र-विशिष्ट आपातकालीन निर्देश
                            </span>
                          </div>
                          
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs leading-snug">
                            {REGIONAL_ALERTS.map((alert, idx) => (
                              <div key={idx} className="p-3 bg-white/50 border border-red-100/50 rounded-xl font-sans">
                                <span className="block font-mono text-[8px] uppercase text-red-300 font-bold tracking-wider leading-none mb-1">{alert.lang}</span>
                                <span className="font-bold text-red-900 text-[11px]">{alert.text}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                      <div className="grid grid-cols-2 gap-3">
                        <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-100 text-center">
                          <span className="block text-[8px] font-mono uppercase font-bold tracking-wider text-slate-400 mb-0.5">AI Confidence</span>
                          <span className="font-sans text-xs font-bold text-slate-800">
                            {screeningResult.confidence}
                          </span>
                        </div>
                        <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-100 text-center">
                          <span className="block text-[8px] font-mono uppercase font-bold tracking-wider text-slate-400 mb-0.5">Diagnosis Type</span>
                          <span className="font-mono text-xs font-bold text-slate-800">
                            PRELIM_ONLY
                          </span>
                        </div>
                      </div>

                      {/* FIELD WORKER ADVISORY */}
                      <div className="space-y-1 bg-slate-50 p-4 rounded-xl border border-slate-100">
                        <span className="text-[9px] font-mono uppercase font-bold text-slate-400 tracking-wider block">
                          Next Action (ASHA Actionable)
                        </span>
                        <p className="text-xs font-sans text-slate-800 leading-relaxed font-semibold">
                          {screeningResult.recommendation}
                        </p>
                      </div>

                      {/* CLINICAL DISCLAIMER */}
                      <div className="text-[9px] text-slate-400 leading-relaxed pt-3.5 border-t border-slate-100 font-sans" id="disclaimer-label">
                        <b>* DISCLAIMER:</b> {screeningResult.disclaimer}
                      </div>

                    </div>
                  )}

                </div>

                {/* Actions bottom */}
                {screeningResult && (
                  <div className="mt-8 pt-4 border-t border-slate-100 space-y-4">
                    {pendingSave && <button type="button" disabled={isProcessing} onClick={retrySave}
                      className="rounded-lg bg-clinical-blue px-4 py-2 font-semibold text-white">Retry save</button>}
                    {savedTo && <div className="p-4 bg-emerald-50/50 border border-emerald-100 rounded-xl flex items-start gap-3">
                      <CheckCircle className="h-5 w-5 text-emerald-600 mt-0.5 shrink-0" />
                      <div>
                        <p className="font-sans font-bold text-xs text-slate-900 leading-none">Record Auto-Saved Successfully</p>
                        <p className="text-[9px] font-sans text-slate-500 mt-1.5 uppercase leading-relaxed font-semibold">
                          {savedTo === "cloud" ? "Saved to cloud screening history." : savedTo === "training" ? "Saved in this training session." : "Saved on this device."}
                        </p>
                      </div>
                    </div>}

                    <button
                      type="button"
                      onClick={() => {
                        // Reset active forms cleanly
                        setNotice("");
                        setSavedTo(null);
                        setPendingSave(null);
                        setPatientId(generatePatientId());
                        setPatientAge("");
                        setPatientGender("");
                        setNotes("");
                        setCustomPhotoBase64(null);
                        setCustomPhotoName("");
                        setScreeningResult(null);
                        setActiveTab("history");
                      }}
                      className="w-full py-3.5 bg-slate-900 hover:bg-black text-white rounded-xl text-xs font-bold uppercase tracking-wider hover:text-white transition-all flex items-center justify-center gap-2 cursor-pointer shadow-sm"
                    >
                      <History className="h-4 w-4" />
                      <span>View in Screening History Logs</span>
                    </button>
                    <p className="text-[9px] text-slate-400 text-center mt-2.5 font-sans uppercase tracking-wider">
                      {training ? "Training records are cleared when you exit training." : "Screening history belongs to the signed-in account."}
                    </p>
                  </div>
                )}

              </div>

            </div>

          </div>
        )}

        {activeTab === "history" && historyError && <p role="alert">{historyError}</p>}
        {/* LOG HISTORY LIST TAB */}
        {activeTab === "history" && (
          <div className="bg-white border border-slate-150 p-6 shadow-[0_8px_30px_rgba(10,92,153,0.03)] rounded-2xl space-y-6">
            
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 pb-4 border-b border-clinical-border">
              <div>
                <h2 className="font-display font-semibold text-xl text-clinical-navy tracking-tight uppercase">{t("history_title")}</h2>
                <p className="text-[10px] font-mono text-clinical-text-secondary uppercase tracking-widest leading-none mt-1.5">{t("history_desc")}</p>
              </div>

              {/* Reload Button */}
              <button
                onClick={fetchScreeningsHistory}
                disabled={loadingHistory}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-white hover:bg-slate-50 text-clinical-blue font-sans font-semibold uppercase tracking-wider border border-clinical-border text-[10px] cursor-pointer rounded-xl transition-all shrink-0 shadow-xs"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingHistory ? "animate-spin" : ""}`} />
                {t("reload_logs")}
              </button>
            </div>

            {/* Filter Toolbars */}
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              {/* Search */}
              <div className="relative sm:col-span-2">
                <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center text-clinical-text-secondary">
                  <Search className="h-4 w-4" />
                </span>
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  aria-label={t("history_search")} placeholder={t("history_search")}
                  className="w-full pl-10 pr-4 py-2.5 bg-white border border-clinical-border rounded-xl text-clinical-text-primary text-xs font-sans focus:outline-none focus:ring-2 focus:ring-clinical-blue/10 focus:border-clinical-blue transition-all"
                />
              </div>

              {/* Risk selector */}
              <div>
                <select
                  aria-label={t("risk_level")} value={riskFilter}
                  onChange={(e) => setRiskFilter(e.target.value as any)}
                  className="w-full px-3 py-2.5 bg-white border border-clinical-border rounded-xl text-clinical-text-primary text-xs font-sans focus:outline-none focus:ring-2 focus:ring-clinical-blue/10 focus:border-clinical-blue transition-all cursor-pointer"
                >
                  <option value="all">{t("all_risks")}</option>
                  <option value="high">{t("high")}</option>
                  <option value="moderate">{t("moderate")}</option>
                  <option value="low">{t("low")}</option>
                </select>
              </div>

              {/* Sync status selector */}
              <div>
                <select
                  aria-label={t("all_records")} value={syncFilter}
                  onChange={(e) => setSyncFilter(e.target.value as any)}
                  className="w-full px-3 py-2.5 bg-white border border-clinical-border rounded-xl text-clinical-text-primary text-xs font-sans focus:outline-none focus:ring-2 focus:ring-clinical-blue/10 focus:border-clinical-blue transition-all cursor-pointer"
                >
                  <option value="all">{t("all_records")}</option>
                  <option value="synced">{t("synced")}</option>
                  <option value="offline">{t("device_only")}</option>
                </select>
              </div>
            </div>

            {loadingHistory && filteredScreenings.length === 0 ? (
              <div className="text-center py-20 text-clinical-text-secondary space-y-2">
                <RefreshCw className="h-8 w-8 text-clinical-coral animate-spin mx-auto" />
                <p className="font-display font-medium text-xs">{t("history_loading")}</p>
              </div>
            ) : filteredScreenings.length === 0 ? (
              <div className="text-center py-20 text-clinical-text-secondary bg-white rounded-2xl border border-dashed border-clinical-border shadow-sm">
                <History className="h-10 w-10 text-clinical-border mx-auto stroke-1.5" />
                <p className="font-display font-medium text-xs text-clinical-text-primary mt-2">{t("no_matches")}</p>
                <p className="text-[10px] text-clinical-text-secondary max-w-xs mx-auto mt-1.5 leading-relaxed">
                  {t("history_empty_hint")}
                </p>
              </div>
            ) : (
              <div className="space-y-6">
                {filteredScreenings.map((record) => legacySimulation(record) ? (
                  <div key={record.id} className="rounded-xl border border-amber-200 p-4">
                    <b>{record.patientId}</b> · {new Date(record.timestamp).toLocaleDateString()}
                    <p>Previous simulated assessment. Review this record before use.</p>
                  </div>
                ) : (
                  <div
                    key={record.id}
                    className={`p-5 rounded-2xl border transition-all ${
                      record.result.anaemia_risk_category === "high"
                        ? "bg-clinical-critical/5 hover:bg-clinical-critical/10 border-clinical-critical/20"
                        : "bg-white hover:bg-slate-50 border-clinical-border"
                    } shadow-[0_8px_30px_rgba(10,92,153,0.03)]`}
                  >
                    <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
                      
                      {/* Patient Identifier Tag */}
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono font-bold text-base text-clinical-navy tracking-tight">
                            {record.patientId}
                          </span>
                          
                          {/* Sync Indicator badges */}
                          {record.isSyncedLocallyOnly ? (
                            <span className="text-[9px] font-bold font-mono px-2 py-0.5 rounded-lg bg-clinical-warning/10 text-clinical-warning border border-clinical-warning/20 animate-pulse uppercase">
                              {training ? "Training" : "Pending Sync"}
                            </span>
                          ) : (
                            <span className="text-[9px] font-bold font-mono px-2 py-0.5 rounded-lg bg-clinical-normal/10 text-clinical-normal border border-clinical-normal/20 uppercase">
                              Cloud Sync
                            </span>
                          )}

                          {record.patientAge != null && (
                            <span className="text-xs font-mono font-bold text-clinical-text-secondary">
                              • Age: {record.patientAge}
                            </span>
                          )}
                          {record.patientGender && (
                            <span className="text-xs font-mono font-bold text-clinical-text-secondary">
                              • {record.patientGender}
                            </span>
                          )}
                        </div>

                        <div className="text-[10px] text-clinical-text-secondary font-mono uppercase tracking-wider">
                          Screened on: {new Date(record.timestamp).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}
                        </div>
                      </div>

                      {/* Display Class category */}
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={`px-2.5 py-1 text-[9px] font-mono font-bold uppercase tracking-wider border rounded-lg ${
                          record.result.anaemia_risk_category === "high"
                            ? "bg-clinical-critical/10 text-clinical-critical border-clinical-critical/20"
                            : record.result.anaemia_risk_category === "moderate" ? "bg-amber-50 text-amber-800 border-amber-200"
                            : "bg-clinical-normal/10 text-clinical-normal border-clinical-normal/20"
                        }`}>
                          {t(record.result.anaemia_risk_category) + " · " + t("risk_level")}
                        </span>

                        {/* Interactive Disposition toggle button to modify database record state! */}
                        {record.result.anaemia_risk_category !== "low" && (
                          <div className="inline-flex items-center bg-clinical-bg-light p-0.5 border border-clinical-border rounded-xl">
                            <button
                              onClick={() => handleUpdateDisposition(record, "pending_phc_visit")}
                              className={`px-3 py-1.5 text-[9px] font-sans font-semibold uppercase rounded-lg cursor-pointer transition-all ${
                                record.disposition === "pending_phc_visit"
                                  ? "bg-clinical-critical text-white shadow-xs"
                                  : "text-clinical-text-secondary hover:text-clinical-text-primary"
                              }`}
                            >
                              Referral Active (Pending PHC)
                            </button>
                            <button
                              onClick={() => handleUpdateDisposition(record, "routine_completed")}
                              className={`px-3 py-1.5 text-[9px] font-sans font-semibold uppercase rounded-lg cursor-pointer transition-all ${
                                record.disposition === "routine_completed"
                                  ? "bg-clinical-normal text-white shadow-xs"
                                  : "text-clinical-text-secondary hover:text-clinical-text-primary"
                              }`}
                            >
                              Follow-up Done (Recovered)
                            </button>
                          </div>
                        )}

                        <button
                          onClick={() => handleDeleteRecord(record.id, record.isSyncedLocallyOnly || false)}
                          className="p-2 text-clinical-text-secondary hover:text-clinical-critical rounded-xl border border-transparent hover:border-clinical-critical/10 hover:bg-clinical-critical/5 transition-all cursor-pointer"
                          title="Delete screening log"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>

                    </div>

                    {/* Result context summary mapping */}
                    <div className="mt-4 pt-3.5 border-t border-clinical-border grid grid-cols-1 md:grid-cols-12 gap-4 text-xs font-sans text-clinical-text-secondary">
                      
                      <div className="md:col-span-8 space-y-2.5">
                        <p className="leading-relaxed text-clinical-text-primary">
                          <b>Eyelid color index:</b> <span className="text-clinical-navy font-mono text-xs font-bold">{record.result.conjunctiva_color}</span> (Capillaries pallor: {record.result.pallor_present ? "Confirmed Eyelid Pale Mucosa" : "Negative color fade indices"}).
                        </p>

                        <p className="leading-relaxed text-clinical-text-primary font-medium">
                          <b className="text-clinical-navy">Ref Advisory:</b> {record.result.recommendation}
                        </p>

                        {/* Editable Patient notes form */}
                        <div className="pt-2">
                          <label className="block text-[9px] font-mono font-bold uppercase text-clinical-text-secondary mb-1.5 leading-none">
                            Action worker log notes (Click field below to update live in cloud DB)
                          </label>
                          <input
                            type="text"
                            aria-label={t("notes")} maxLength={2000} defaultValue={record.notes || ""}
                            onBlur={(e) => handleUpdateNotes(record, e.target.value)}
                            placeholder="Add clinic progress, iron counts, dates..."
                            className="w-full px-3.5 py-2.5 bg-clinical-bg-light border border-clinical-border rounded-xl text-clinical-text-primary text-xs font-sans placeholder:italic focus:outline-none focus:bg-white focus:border-clinical-blue focus:ring-2 focus:ring-clinical-blue/5 transition-all"
                          />
                        </div>
                      </div>

                      {/* Display eye thumbnail simulated base64 representation */}
                      <div className="md:col-span-4 flex items-center justify-start md:justify-end">
                        <div className="relative h-16 w-28 bg-clinical-bg-light border border-clinical-border rounded-xl overflow-hidden shrink-0 shadow-xs">
                          {record.imageBase64?.startsWith("data:image/") && <img src={record.imageBase64}
                            className="h-full w-full object-cover" alt="Screening photo" loading="lazy" />}
                          <div className="absolute inset-x-0 bottom-0 bg-clinical-navy/95 text-white font-mono text-[8px] uppercase tracking-wider text-center py-0.5">
                            Eyelid Photo
                          </div>
                        </div>
                      </div>

                    </div>

                    {/* GEMINI INTELLIGENCE CLINICAL ADVISORY BLOCK */}
                    <div className="mt-4 pt-3.5 border-t border-dashed border-clinical-border">
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                        <div className="flex items-center gap-2">
                          <Sparkles className="h-4.5 w-4.5 text-clinical-blue shrink-0" />
                          <div>
                            <span className="block text-[10px] font-mono font-bold uppercase text-clinical-navy leading-none">
                              Rakta Drishti Case Intelligence
                            </span>
                            <span className="text-[9px] font-sans text-clinical-text-secondary mt-1.5 uppercase block leading-none font-medium">
                              Review the recorded finding and its follow-up recommendation
                            </span>
                          </div>
                        </div>
                        
                        <button
                          type="button"
                          onClick={() => triggerGeminiIntelligence(record)}
                          disabled={training || intelLoading[record.id]}
                          className="px-4 py-2 bg-clinical-blue hover:bg-clinical-blue/90 disabled:bg-slate-200 text-white font-sans text-[10px] font-bold uppercase tracking-wider rounded-xl cursor-pointer flex items-center justify-center gap-1.5 transition-all self-start sm:self-auto shadow-xs"
                        >
                          {intelLoading[record.id] ? (
                            <>
                              <RefreshCw className="h-3 w-3 animate-spin text-white" />
                              <span>Compiling...</span>
                            </>
                          ) : intelReports[record.id] ? (
                            <>
                              <Sparkles className="h-3 w-3 text-amber-500 fill-amber-500" />
                              <span>{expandedIntelRecords[record.id] ? "Hide Advisory Card" : "Show Advisory Card"}</span>
                            </>
                          ) : (
                            <>
                              <Sparkles className="h-3 w-3" />
                              <span>Analyze with Rakta Drishti AI</span>
                            </>
                          )}
                        </button>
                      </div>

                      {/* Expandable Markdown Report Drawer */}
                      {intelReports[record.id] && expandedIntelRecords[record.id] && (
                        <div className="mt-4 p-5 bg-clinical-navy text-white border border-clinical-navy/35 rounded-2xl shadow-lg text-xs space-y-4">
                          <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
                            <div className="flex items-center gap-2">
                              <Sparkles className="h-4 w-4 text-clinical-sky" />
                              <span className="font-mono text-[9px] font-bold uppercase tracking-wider text-clinical-sky">
                                COMPILER: Rakta Drishti Intelli-Adviser
                              </span>
                            </div>
                            <span className="text-[8px] font-mono uppercase bg-clinical-blue/30 text-clinical-sky px-2.5 py-0.5 rounded border border-clinical-blue/20">
                              System Ready
                            </span>
                          </div>

                          <div className="prose prose-invert prose-xs max-w-none text-slate-200 leading-relaxed space-y-3 font-sans">
                            {intelReports[record.id].split("\n").map((line, lIdx) => {
                              if (line.startsWith("###")) {
                                return (
                                  <h4 key={lIdx} className="font-sans font-bold text-xs uppercase tracking-wider text-clinical-sky mt-4 pb-1 border-b border-white/10">
                                    {line.replace("###", "").trim()}
                                  </h4>
                                );
                              }
                              if (line.trim().startsWith("-")) {
                                return (
                                  <li key={lIdx} className="ml-4 list-disc text-slate-200">
                                    {line.replace("-", "").trim()}
                                  </li>
                                );
                              }
                              return (
                                <p key={lIdx} className="text-slate-300">
                                  {line}
                                </p>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>

                  </div>
                ))}
              </div>
            )}

          </div>
        )}

        {/* ANALYTICS BENTO BOARD TAB */}
        {activeTab === "analytics" && (
          <div className="space-y-6">
            
            {/* Bento statistics grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              
              <div className="bg-white p-5 border border-slate-100 rounded-2xl shadow-[0_8px_30px_rgba(10,92,153,0.04)] flex flex-col justify-between">
                <div>
                  <span className="text-[9px] font-sans font-bold text-slate-400 uppercase tracking-wider block">Patients Screened</span>
                  <span className="text-3xl font-sans font-bold text-slate-900 block mt-1.5">{totalCount}</span>
                </div>
                <div className="text-[10px] font-sans font-bold text-slate-400 uppercase tracking-wider mt-4">
                  Completed screenings
                </div>
              </div>

              <div className="bg-white p-5 border border-slate-100 rounded-2xl shadow-[0_8px_30px_rgba(10,92,153,0.04)] flex flex-col justify-between">
                <div>
                  <span className="text-[9px] font-sans font-bold text-slate-400 uppercase tracking-wider block">High Anaemia Cases</span>
                  <span className="text-3xl font-sans font-bold text-red-600 block mt-1.5">{highRiskCount}</span>
                </div>
                <div className="text-[10px] font-sans font-bold text-red-700 bg-red-50 border border-red-100/50 px-2.5 py-1 rounded-lg inline-block mt-4 self-start">
                  {totalCount > 0 ? Math.round((highRiskCount / totalCount) * 100) : 0}% Referral Ratio
                </div>
              </div>

              <div className="bg-white p-5 border border-slate-100 rounded-2xl shadow-[0_8px_30px_rgba(10,92,153,0.04)] flex flex-col justify-between">
                <div>
                  <span className="text-[9px] font-sans font-bold text-slate-400 uppercase tracking-wider block">PHC Referrals Pending</span>
                  <span className="text-3xl font-sans font-bold text-amber-600 block mt-1.5">{pendingFollowUps}</span>
                </div>
                <p className="text-[10px] font-sans font-bold text-slate-400 uppercase tracking-wider mt-4">
                  Visits outstanding
                </p>
              </div>

              <div className="bg-white p-5 border border-slate-100 rounded-2xl shadow-[0_8px_30px_rgba(10,92,153,0.04)] flex flex-col justify-between">
                <div>
                  <span className="text-[9px] font-sans font-bold text-slate-400 uppercase tracking-wider block">Follow-up Complete</span>
                  <span className="text-3xl font-sans font-bold text-emerald-600 block mt-1.5">{followUpRate}%</span>
                </div>
                {/* ProgressBar */}
                <div className="w-full bg-slate-50 h-2 border border-slate-100 rounded-full mt-4 overflow-hidden">
                  <div className="bg-emerald-500 h-full rounded-full transition-all duration-500" style={{ width: `${followUpRate}%` }}></div>
                </div>
              </div>

            </div>

            {/* Referral analytics charts detail blocks */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              
              {/* Classification Summary */}
              <div className="bg-white border border-slate-100 p-6 shadow-[0_8px_30px_rgba(10,92,153,0.04)] rounded-2xl space-y-4">
                <h3 className="font-sans font-bold text-sm text-slate-900 tracking-tight border-b border-slate-100 pb-2.5 leading-none">Anaemia Index Distribution</h3>
                
                {totalCount === 0 ? (
                  <p className="text-xs font-sans text-slate-400 py-12 text-center">Screen some patients first to view the chart distribution.</p>
                ) : (
                  <div className="space-y-4 py-2">
                    <div className="space-y-1.5">
                      <div className="flex justify-between text-xs font-sans">
                        <span className="text-slate-600 font-medium">Low risk</span>
                        <span className="font-bold text-slate-900">{lowRiskCount} case(s)</span>
                      </div>
                      <div className="w-full bg-slate-50 h-3 border border-slate-100 rounded-full overflow-hidden flex">
                        <div className="bg-emerald-500 rounded-full" style={{ width: `${(lowRiskCount / totalCount) * 100}%` }}></div>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex justify-between text-xs font-sans">
                        <span className="text-slate-600 font-medium">Moderate risk</span>
                        <span className="font-bold text-slate-900">{moderateRiskCount} case(s)</span>
                      </div>
                      <div className="w-full bg-slate-50 h-3 border border-slate-100 rounded-full overflow-hidden flex">
                        <div className="bg-amber-500 rounded-full" style={{ width: `${(moderateRiskCount / totalCount) * 100}%` }}></div>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex justify-between text-xs font-sans">
                        <span className="text-slate-600 font-medium">High risk</span>
                        <span className="font-bold text-slate-900">{highRiskCount} case(s)</span>
                      </div>
                      <div className="w-full bg-slate-50 h-3 border border-slate-100 rounded-full overflow-hidden flex">
                        <div className="bg-red-500 rounded-full" style={{ width: `${(highRiskCount / totalCount) * 100}%` }}></div>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Patient disposition list tracker */}
              <div className="bg-white border border-slate-100 p-6 shadow-[0_8px_30px_rgba(10,92,153,0.04)] rounded-2xl space-y-4">
                <h3 className="font-sans font-bold text-sm text-slate-900 tracking-tight border-b border-slate-100 pb-2.5 leading-none">Referrals Outcomes Follow-up List</h3>
                
                {highRiskCount + moderateRiskCount === 0 ? (
                  <p className="text-xs font-sans text-slate-400 py-12 text-center leading-relaxed">No referred cases in screening history.</p>
                ) : (
                  <div className="space-y-2 mt-2 max-h-[140px] overflow-y-auto pr-1">
                    {reviewable.filter(s => s.result.anaemia_risk_category !== "low").map(rec => (
                      <div key={rec.id} className="flex justify-between items-center text-xs p-3 bg-slate-50 border border-slate-100 rounded-xl">
                        <div className="font-mono font-bold text-slate-800">{rec.patientId}</div>
                        <div className="inline-flex items-center gap-2">
                          <span className={`h-2 w-2 rounded-full ${rec.disposition === "routine_completed" ? "bg-emerald-500 animate-pulse" : "bg-red-500"}`}></span>
                          <span className="text-[9px] font-sans font-bold uppercase text-slate-500 tracking-wider">
                            {rec.disposition === "routine_completed" ? "Visited PHC (Saved)" : "Pending Action Visit"}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

            </div>

          </div>
        )}

        {/* GEMINI AI CHATBOT TAB */}
        {activeTab === "chatbot" && (
          <div className="bg-white border border-clinical-border shadow-[0_8px_30px_rgba(10,92,153,0.03)] rounded-2xl overflow-hidden grid grid-cols-1 md:grid-cols-12 min-h-[550px]">
            
            {/* Left Prompt Guidance Sidebar (4 cols) */}
            <div className="md:col-span-4 bg-clinical-bg-light p-6 border-b border-clinical-border md:border-b-0 md:border-r border-clinical-border space-y-6 flex flex-col justify-between">
              <div className="space-y-4">
                <div className="flex items-center gap-2 border-b border-clinical-border pb-3">
                  <span className="flex h-5 w-5 bg-clinical-navy text-white text-[10px] font-mono font-bold items-center justify-center rounded-lg">05</span>
                  <h2 className="font-display font-semibold text-sm uppercase text-clinical-navy tracking-tight flex items-center gap-1.5 leading-none">
                    <Sparkles className="h-4 w-4 text-clinical-blue animate-pulse" />
                    Chatbot Guide
                  </h2>
                </div>
                <p className="text-xs text-clinical-text-secondary leading-relaxed font-sans font-medium">
                  Ask the <strong className="text-clinical-navy">Rakta Drishti AI Assistant</strong> for clinical advice on nutritional suggestions, meal plans, or national guidelines.
                </p>

                <div className="space-y-2.5 pt-2">
                  <span className="text-[9px] font-mono uppercase font-bold tracking-widest text-clinical-text-secondary block">Suggested Topics</span>
                  
                  <button
                    onClick={() => {
                      setChatInput("What local foods should I advise to a pregnant mother who has pale mucosa?");
                    }}
                    className="w-full text-left p-3.5 bg-white hover:bg-slate-50 transition-all text-xs border border-clinical-border rounded-xl cursor-pointer font-sans font-semibold text-clinical-navy shadow-xs"
                  >
                    🍎 Iron-rich local diets
                  </button>

                  <button
                    onClick={() => {
                      setChatInput("How should I perform the palpebral conjunctiva pull-down technique safely?");
                    }}
                    className="w-full text-left p-3.5 bg-white hover:bg-slate-50 transition-all text-xs border border-clinical-border rounded-xl cursor-pointer font-sans font-semibold text-clinical-navy shadow-xs"
                  >
                    👁️ Eyelid pull-down technique
                  </button>

                  <button
                    onClick={() => {
                      setChatInput("What is the suggested IFA tablet dosage under Ansania Mukt Bharat guidelines?");
                    }}
                    className="w-full text-left p-3.5 bg-white hover:bg-slate-50 transition-all text-xs border border-clinical-border rounded-xl cursor-pointer font-sans font-semibold text-clinical-navy shadow-xs"
                  >
                    💊 National IFA tablet guidelines
                  </button>
                </div>
              </div>

              <div className="pt-4 border-t border-clinical-border">
                <div className="p-3.5 bg-clinical-warning/5 border border-clinical-warning/20 rounded-xl items-start gap-2 flex">
                  <AlertTriangle className="h-4 w-4 text-clinical-warning shrink-0 mt-0.5" />
                  <p className="text-[10px] font-sans text-clinical-text-secondary leading-normal font-medium">
                    AI suggestions are educational. Refer any pale mucous patient to nearest PHC immediately for clinical Hb tracking.
                  </p>
                </div>
              </div>
            </div>

            {/* Right Active Chat Box Panel (8 cols) */}
            <div className="md:col-span-8 flex flex-col justify-between h-[550px] bg-white">
              
              {/* Header */}
              <div className="bg-clinical-navy text-white p-4 flex items-center justify-between border-b border-clinical-border">
                <div className="flex items-center gap-2.5">
                  <div className="h-2 w-2 bg-clinical-normal rounded-full animate-ping"></div>
                  <div>
                    <span className="block text-xs font-display font-semibold uppercase tracking-wider leading-none">AI Health Companion</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setChatMessages([
                      {
                        role: "model",
                        text: "Conversation reset! Namaste, I am Rakta Drishti, ready for a new anaemia risk screening session. Please enter the Patient Name or ID to begin.",
                        timestamp: new Date().toISOString()
                      }
                    ]);
                  }}
                  className="px-3 py-1.5 text-[9px] font-sans font-semibold uppercase tracking-wider bg-white/10 border border-white/20 hover:bg-white/20 text-white cursor-pointer rounded-lg transition-all"
                >
                  Clear History
                </button>
              </div>

              {/* Message scroll container */}
              <div className="flex-1 p-6 overflow-y-auto space-y-4 bg-slate-50/50">
                {chatMessages.map((msg, index) => (
                  <div
                    key={index}
                    className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
                  >
                    <div
                      className={`max-w-[85%] p-4 rounded-2xl border ${
                        msg.role === "user"
                          ? "bg-clinical-blue border-clinical-blue text-white rounded-tr-none shadow-xs"
                          : "bg-white border-clinical-border text-clinical-navy rounded-tl-none shadow-xs"
                      }`}
                    >
                      <div className="flex justify-between items-center mb-2 pb-1.5 border-b border-dashed border-slate-100 gap-4">
                        <div className="flex items-center gap-1.5">
                          <span className={`text-[8px] font-mono uppercase tracking-wider font-bold ${msg.role === "user" ? "text-white/80" : "text-clinical-blue"}`}>
                            {msg.role === "user" ? "ASHA Worker" : "Rakta Drishti AI Intel"}
                          </span>
                          {msg.role === "model" && (
                            <button
                              type="button" 
                              onClick={() => speakText(msg.text, `chat_msg_${index}`)}
                              className={`p-1 border border-slate-200 hover:border-slate-350 cursor-pointer rounded-lg transition-all ${
                                currentlySpeakingId === `chat_msg_${index}` ? "bg-clinical-blue text-white animate-pulse" : "bg-slate-50 text-slate-800"
                              }`}
                              title="Listen to Advice"
                            >
                              <Volume2 className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                        <span className={`text-[8px] font-mono ${msg.role === "user" ? "text-white/70" : "text-slate-400"}`}>
                          {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                      
                      <div className="text-xs font-medium font-sans leading-relaxed whitespace-pre-line max-w-none">
                        {msg.text}
                      </div>
                    </div>
                  </div>
                ))}

                {chatLoading && (
                  <div className="flex justify-start">
                    <div className="max-w-[85%] p-4 bg-white border border-clinical-border rounded-2xl rounded-tl-none shadow-xs flex items-center gap-2">
                      <RefreshCw className="h-3.5 w-3.5 animate-spin text-clinical-blue" />
                      <span className="font-mono text-[9px] uppercase font-bold tracking-wider text-clinical-navy">Rakta Drishti AI is compiling response...</span>
                    </div>
                  </div>
                )}
              </div>

              {/* Chat action input forms */}
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (training || !chatInput.trim() || chatLoading) return;

                  const userMsg = chatInput;
                  setChatInput("");
                  const stampedUserMessage = {
                    role: "user" as const,
                    text: userMsg,
                    timestamp: new Date().toISOString()
                  };
                  
                  // Optimistic state set
                  setChatMessages(prev => [...prev, stampedUserMessage]);
                  setChatLoading(true);

                  try {
                    const response = await requestAnalysis("/api/chat", {
                      message: userMsg, chatHistory: chatMessages, lang: selectedLang
                    });

                    if (!response.ok) {
                      throw new Error("Chat service was temporarily interrupted.");
                    }

                    const result = await response.json();
                    setChatMessages(prev => [
                      ...prev,
                      {
                        role: "model",
                        text: result.reply,
                        timestamp: new Date().toISOString()
                      }
                    ]);
                  } catch (err: any) {
                    console.error("Chat failure:", err);
                    setChatMessages(prev => [
                      ...prev,
                      {
                        role: "model",
                        text: "An error occurred fetching Rakta Drishti AI prompt guidance. Check internet parameters or ask your block healthcare administrator if the database API is fully provisioned.",
                        timestamp: new Date().toISOString()
                      }
                    ]);
                  } finally {
                    setChatLoading(false);
                  }
                }}
                className="p-4 bg-white border-t border-clinical-border flex gap-3"
              >
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Type patient symptoms, nutrition queries, or techniques..."
                  className="flex-1 px-4 py-3 bg-slate-50 border border-clinical-border rounded-xl text-xs font-sans placeholder:italic focus:outline-none focus:bg-white focus:border-clinical-blue focus:ring-2 focus:ring-clinical-blue/5 transition-all"
                />
                <button
                  type="submit"
                  disabled={training || chatLoading || !chatInput.trim()}
                  className="px-6 py-3 bg-clinical-blue hover:bg-clinical-blue/90 text-white font-sans text-xs font-bold uppercase tracking-wider rounded-xl cursor-pointer disabled:bg-slate-200 disabled:cursor-not-allowed transition-all shrink-0 shadow-xs"
                >
                  Send Query
                </button>
              </form>

            </div>

          </div>
        )}

        {/* ACADEMIC RESEARCH & DEVELOPMENT PAGE (LAST PAGE) */}
        {activeTab === "education" && (
          <div className="bg-white border border-slate-200 p-8 shadow-[0_8px_30px_rgba(10,92,153,0.03)] rounded-2xl space-y-6 animate-fade-in" id="academic-credits-page">
            <div className="flex items-start gap-4 border-b border-slate-100 pb-5">
              <div className="p-3 bg-clinical-blue/10 text-clinical-blue rounded-2xl">
                <Award className="h-6 w-6 shrink-0" />
              </div>
              <div>
                <h2 className="font-sans font-bold text-base uppercase tracking-wider text-slate-900 leading-tight">
                  Academic Research &amp; Development Credits
                </h2>
                <p className="text-[11px] text-clinical-blue font-mono uppercase tracking-widest font-bold mt-1">
                  Vignan’s Institute of Information Technology (Autonomous)
                </p>
              </div>
            </div>

            <div className="space-y-6">
              <div className="bg-slate-50/80 p-5 rounded-2xl border border-slate-150">
                <span className="block text-[9px] font-mono font-bold uppercase tracking-widest text-clinical-mint mb-2">
                  Project &amp; Patent Title
                </span>
                <p className="text-sm font-semibold text-slate-900 leading-relaxed italic font-sans">
                  "A Mobile Computing Apparatus and Method for Dynamically Optimizing Physiological Image Acquisition and Computational Resource Allocation During Offline Biometric Evaluation"
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
                <div className="bg-slate-50/40 p-5 rounded-2xl border border-slate-100/80 space-y-3">
                  <span className="block text-[9px] font-mono font-bold uppercase tracking-widest text-slate-400">
                    Research Guide &amp; Institution
                  </span>
                  <div className="text-xs font-sans space-y-2">
                    <p className="font-bold text-slate-900 text-sm">Dr. J. Peter Praveen</p>
                    <p className="text-slate-600 font-semibold text-xs">Department of Artificial Intelligence and Data Science</p>
                    <p className="text-slate-500 font-medium text-[11px]">Vignan’s Institute of Information Technology</p>
                    <p className="text-slate-400 text-[10px]">Visakhapatnam, Andhra Pradesh, India</p>
                  </div>
                </div>

                <div className="bg-slate-50/40 p-5 rounded-2xl border border-slate-100/80 space-y-3">
                  <span className="block text-[9px] font-mono font-bold uppercase tracking-widest text-slate-400">
                    Research Team (Prepared By)
                  </span>
                  <ul className="text-xs font-sans font-semibold text-slate-700 space-y-2.5">
                    <li className="flex items-center justify-between gap-1.5 py-1 border-b border-slate-100/50">
                      <span className="text-slate-800">• Seera Rohit</span>

                    </li>
                    <li className="flex items-center justify-between gap-1.5 py-1 border-b border-slate-100/50">
                      <span className="text-slate-800">• Shaik Mubeena Firdos</span>

                    </li>
                    <li className="flex items-center justify-between gap-1.5 py-1 border-b border-slate-100/50">
                      <span className="text-slate-800">• Porapu Pavan Sandeep Kumar</span>

                    </li>
                    <li className="flex items-center justify-between gap-1.5 py-1 border-b border-slate-100/50">
                      <span className="text-slate-800">• Prathaparao Manasa</span>

                    </li>
                    <li className="flex items-center justify-between gap-1.5 py-1">
                      <span className="text-slate-800">• Rapala Pragna Sri</span>

                    </li>
                  </ul>
                </div>
              </div>
            </div>
          </div>
        )}

      </main>

      {/* Mobile persistent bottom bar on physical screen */}
      {isMobileView && (
        <div className={`${showAndroidFrame ? "absolute" : "fixed"} bottom-0 left-0 right-0 bg-white border-t border-rose-100 px-2 py-1.5 pb-safe z-40 shadow-[0_-4px_12px_rgba(0,0,0,0.03)] flex justify-around`}>
          {[
            { id: "new", label: t("tab_new"), icon: Camera },
            { id: "history", label: t("tab_history"), icon: History, badge: screenings.length },
            { id: "analytics", label: t("tab_analytics"), icon: BarChart2 },
            { id: "chatbot", label: t("tab_chatbot"), icon: MessageSquare },
            { id: "education", label: t("tab_education"), icon: Award }
          ].map((tab) => {
            const TabIcon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as any)}
                className="flex flex-col items-center justify-center py-1 px-2.5 rounded-2xl relative transition-all active:scale-95 cursor-pointer flex-1 font-sans"
              >
                <div className={`px-4 py-0.5 rounded-full mb-0.5 transition-all ${
                  isActive ? "bg-rose-50 text-rose-600" : "text-zinc-400 hover:text-zinc-700"
                }`}>
                  <TabIcon className="h-4.5 w-4.5" />
                </div>
                <span className={`text-[9px] tracking-tight font-bold uppercase ${
                  isActive ? "text-rose-600 font-extrabold" : "text-zinc-400 font-bold"
                }`}>
                  {tab.label.split(' ')[0]}
                </span>
                {tab.badge !== undefined && tab.badge > 0 && (
                  <span className="absolute top-1 right-3 px-1 py-0.2 min-w-[14px] bg-rose-600 text-white text-[8px] rounded-full font-bold leading-none text-center">
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Android Device swipe indicator pill */}
      {showAndroidFrame && (
        <div className="absolute bottom-1 left-1/2 transform -translate-x-1/2 w-28 h-1 bg-slate-300 rounded-full z-40 shrink-0"></div>
      )}

      {/* Desktop traditional footer only */}
      {!isMobileView && (
        <footer className="bg-white border-t border-slate-200 py-8 mt-16 text-center text-[10px] font-mono font-bold uppercase tracking-wide text-slate-500 font-sans select-none shrink-0">
          <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row justify-between items-center gap-4">
            <div>
              &copy; 2026 Rakta Drishti Platform. Created under Guidance of Dr. J. Peter Praveen.
            </div>
            <div className="flex gap-4">
              <span className="cursor-pointer hover:underline">Vignan’s Institute of Information Technology</span>
              <span className="cursor-pointer hover:underline">Department of AI &amp; DS</span>
            </div>
          </div>
        </footer>
      )}

      </div> {/* Close Simulated Device Container Shell */}

      {/* RIGHT COLUMN: Android Pro-Guidelines side card layout */}
      {showAndroidFrame && (
        <div className="max-w-md bg-white border border-slate-200/80 p-6 rounded-2xl shadow-xl space-y-5 lg:mt-8 shrink-0 font-sans select-none animate-fade-in">
          <div className="flex items-center gap-2 pb-3 border-b border-rose-100">
            <div className="h-9 w-9 bg-rose-50 text-rose-600 rounded-xl flex items-center justify-center text-lg shadow-sm">
              📱
            </div>
            <div>
              <h3 className="font-bold text-slate-900 text-sm">ASHA Handset Suite</h3>
              <p className="text-[10px] text-slate-400 uppercase tracking-widest font-mono">Mobile OS Simulation API</p>
            </div>
          </div>

          <p className="text-xs text-slate-600 leading-relaxed">
            This viewport is highly responsive, adapting directly to physical tablet and mobile smartphone environments to streamline on-the-field clinical operations.
          </p>

          <div className="space-y-4">
            <div className="flex gap-3">
              <div className="h-6 w-6 bg-rose-50 rounded-lg text-rose-600 flex items-center justify-center font-bold text-xs shrink-0 mt-0.5 font-sans">
                1
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-800">Bottom-Anchored Thumb Navigation</p>
                <p className="text-[11px] text-slate-505 leading-normal mt-0.5">
                  Designed for rural one-handed clinic diagnostics. Key actions, prompts, and options are kept within immediate swipe radius.
                </p>
              </div>
            </div>

            <div className="flex gap-3">
              <div className="h-6 w-6 bg-indigo-50 rounded-lg text-indigo-600 flex items-center justify-center font-bold text-xs shrink-0 mt-0.5 font-sans">
                2
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-800">Adaptive Touch Grid</p>
                <p className="text-[11px] text-slate-505 leading-normal mt-0.5">
                  Logs automatically re-align into stackable triage tiles instead of wide desktop table rows that drop off small screens.
                </p>
              </div>
            </div>

            <div className="flex gap-3">
              <div className="h-6 w-6 bg-emerald-50 rounded-lg text-emerald-600 flex items-center justify-center font-bold text-xs shrink-0 mt-0.5 font-sans">
                3
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-800">Precision Guidelines Overlay</p>
                <p className="text-[11px] text-slate-505 leading-normal mt-0.5">
                  The mobile layout is visually optimized with alignment overlays for camera eyelid scanning and high-contrast diagnostic indicators.
                </p>
              </div>
            </div>
          </div>

          <div className="bg-amber-50 border border-amber-200 p-3.5 rounded-xl flex items-start gap-4 text-xs mt-4 font-sans">
            <Info className="h-4 w-4 text-amber-500 mt-0.5 shrink-0" />
            <p className="text-amber-800 leading-relaxed font-sans text-[11px]">
              <b>Auto View Trigger:</b> Resize your workspace browser width below 768px to launch full mobile deployment mode directly.
            </p>
          </div>
        </div>
      )}

      </div> {/* Close Horizontal row */}

    </div>
  );
}

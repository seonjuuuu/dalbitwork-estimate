import { createContext, useContext, useState, useCallback, useEffect, type ReactNode } from 'react';
import { type DocumentData, type DocumentItem, type DocumentType, type NotesMode, type OptionalItem, defaultProposal, defaultEstimate } from '@/lib/types';
import { nanoid } from 'nanoid';
import { trpc } from '@/lib/trpc';

interface EstimateContextType {
  currentDoc: DocumentData;
  setCurrentDoc: React.Dispatch<React.SetStateAction<DocumentData>>;
  proposals: DocumentData[];
  estimates: DocumentData[];
  newDocument: (type: DocumentType) => void;
  loadDraft: (draft: EstimateDraft) => void;
  saveDocument: () => void;
  loadDocument: (id: string, type: DocumentType) => void;
  deleteDocument: (id: string, type: DocumentType) => void;
  addItem: () => void;
  removeItem: (id: string) => void;
  updateItem: (id: string, field: keyof DocumentItem, value: string) => void;
  addOptionalItem: () => void;
  removeOptionalItem: (id: string) => void;
  updateOptionalItem: (id: string, field: keyof OptionalItem, value: string) => void;
  toggleOptionalItemVisible: (id: string) => void;
  addNote: () => void;
  removeNote: (index: number) => void;
  updateNote: (index: number, value: string) => void;
  reorderNotes: (oldIndex: number, newIndex: number) => void;
  reorderItems: (oldIndex: number, newIndex: number) => void;
  copyFromDocument: (doc: DocumentData) => void;
  isLoadingDocuments: boolean;
  isSaving: boolean;
}

const EstimateContext = createContext<EstimateContextType | null>(null);

export interface EstimateDraft {
  type: DocumentType;
  clientName?: string;
  contactName?: string;
  contactPhone?: string;
  contactEmail?: string;
  noContact?: boolean;
  projectName?: string;
  platform?: string;
  businessType?: string;
  items?: { name: string; quantity: string; unitPrice?: string; originalPrice: string; discountPrice?: string; discountAmount?: string; kind?: 'section' }[];
  optionalItems?: { name: string; description?: string; quantity?: string; price?: string; payer?: string }[];
  notes?: string[];
}

/** Convert a DB document row into the frontend DocumentData shape */
function dbDocToLocal(doc: {
  id: number;
  type: "proposal" | "estimate";
  title: string;
  memo: string | null;
  clientName: string;
  contactName: string;
  projectName: string;
  platform: string;
  date: string;
  items: { id: string; name: string; quantity: string; unitPrice?: string; originalPrice: string; discountPrice: string; discountAmount?: string; kind?: 'section' }[];
  notes: string[];
  notesMode: "list" | "freeform";
  freeformNotes: string | null;
  totalMin: number;
  totalMax: number;
  useRange?: boolean;
  contactPhone: string;
  contactEmail?: string;
  noContact?: boolean;
  businessType: string;
  optionalItems?: { id: string; name: string; description: string; quantity: string; price: string; payer: string }[];
  signToken?: string | null;
  signedAt?: Date | string | null;
  signerName?: string | null;
  signatureDataUrl?: string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
}): DocumentData {
  return {
    id: String(doc.id),
    type: doc.type,
    title: doc.title || '',
    memo: doc.memo || '',
    clientName: doc.clientName || '',
    contactName: doc.contactName || '',
    projectName: doc.projectName || '',
    platform: doc.platform || '',
    date: doc.date || '',
    items: (doc.items || []).map((item) => ({
      id: item.id || nanoid(),
      name: item.name || '',
      quantity: item.quantity || '',
      unitPrice: item.unitPrice || '',
      originalPrice: item.originalPrice || '',
      discountPrice: item.discountPrice || '',
      discountAmount: item.discountAmount || '',
      ...(item.kind === 'section' && { kind: 'section' as const }),
    })),
    notes: doc.notes || [],
    notesMode: (doc.notesMode as NotesMode) || 'list',
    freeformNotes: doc.freeformNotes || null,
    templateVariables: (doc as any).templateVariables || null,
    totalMin: doc.totalMin || 0,
    totalMax: doc.totalMax || 0,
    useRange: doc.useRange !== false,
    extraDiscountType: ((doc as any).extraDiscountType as 'percent' | 'amount' | 'direct') || null,
    extraDiscountValue: (doc as any).extraDiscountValue || 0,
    depositRatio: (doc as any).depositRatio || 50,
    contactPhone: doc.contactPhone || '',
    contactEmail: doc.contactEmail || '',
    noContact: doc.noContact || false,
    businessType: doc.businessType || '',
    optionalItems: (doc.optionalItems || []).map((item) => ({
      id: item.id || nanoid(),
      name: item.name || '',
      description: item.description || '',
      quantity: item.quantity || '',
      price: item.price || '',
      payer: item.payer || '',
    })),
    signToken: doc.signToken || null,
    signedAt: doc.signedAt ? (typeof doc.signedAt === 'string' ? doc.signedAt : new Date(doc.signedAt).toISOString()) : null,
    signerName: doc.signerName || null,
    signatureDataUrl: doc.signatureDataUrl || null,
    createdAt: typeof doc.createdAt === 'string' ? doc.createdAt : new Date(doc.createdAt).toISOString(),
    updatedAt: typeof doc.updatedAt === 'string' ? doc.updatedAt : new Date(doc.updatedAt).toISOString(),
  };
}

export function EstimateProvider({ children }: { children: ReactNode }) {
  const [currentDoc, setCurrentDoc] = useState<DocumentData>(() => ({
    ...defaultProposal,
    id: '',
    title: '',
    memo: '',
    items: defaultProposal.items.map((item) => ({ ...item, id: nanoid() })),
    notes: [...defaultProposal.notes],
    notesMode: 'list',
    freeformNotes: null,
    templateVariables: null,
  }));

  const [isSaving, setIsSaving] = useState(false);

  // Fetch documents from DB via tRPC
  const proposalsQuery = trpc.documents.list.useQuery({ type: 'proposal' });
  const estimatesQuery = trpc.documents.list.useQuery({ type: 'estimate' });
  const utils = trpc.useUtils();

  // Convert DB results to local format
  const proposals: DocumentData[] = (proposalsQuery.data || []).map(dbDocToLocal);
  const estimates: DocumentData[] = (estimatesQuery.data || []).map(dbDocToLocal);

  // tRPC mutations
  const createMutation = trpc.documents.create.useMutation({
    onSuccess: () => {
      utils.documents.list.invalidate();
    },
  });

  const updateMutation = trpc.documents.update.useMutation({
    onSuccess: () => {
      utils.documents.list.invalidate();
    },
  });

  const deleteMutation = trpc.documents.delete.useMutation({
    onSuccess: () => {
      utils.documents.list.invalidate();
    },
  });

  const newDocument = useCallback((type: DocumentType) => {
    const template = type === 'proposal' ? defaultProposal : defaultEstimate;
    setCurrentDoc({
      ...template,
      id: '', // Empty ID means new document (not yet saved to DB)
      title: '',
      memo: '',
      date: new Date().toISOString().split('T')[0],
      items: template.items.map((item) => ({ ...item, id: nanoid() })),
      notes: [...template.notes],
      notesMode: 'list',
      freeformNotes: null,
      templateVariables: null,
    });
  }, []);

  const loadDraft = useCallback((draft: EstimateDraft) => {
    const template = draft.type === 'proposal' ? defaultProposal : defaultEstimate;
    setCurrentDoc({
      ...template,
      id: '',
      title: '',
      memo: '',
      clientName: draft.clientName || '',
      contactName: draft.contactName || '',
      contactPhone: draft.contactPhone || '',
      contactEmail: draft.contactEmail || '',
      projectName: draft.projectName || '',
      platform: draft.platform || template.platform,
      businessType: draft.businessType || '',
      date: new Date().toISOString().split('T')[0],
      items: (draft.items && draft.items.length > 0 ? draft.items : template.items).map((item) => ({
        id: nanoid(),
        name: item.name,
        quantity: item.quantity,
        unitPrice: item.unitPrice || '',
        originalPrice: item.originalPrice,
        discountPrice: item.discountPrice || '',
        discountAmount: item.discountAmount || '',
        ...(item.kind === 'section' && { kind: 'section' as const }),
      })),
      notes: draft.notes && draft.notes.length > 0 ? draft.notes : [...template.notes],
      notesMode: 'list',
      freeformNotes: null,
      templateVariables: null,
      optionalItems: (draft.optionalItems || []).map((item) => ({
        id: nanoid(),
        name: item.name,
        description: item.description || '',
        quantity: item.quantity || '1',
        price: item.price || '',
        payer: item.payer || '',
      })),
    });
  }, []);

  const saveDocument = useCallback(async () => {
    setIsSaving(true);
    try {
      const payload = {
        type: currentDoc.type,
        title: currentDoc.title || '',
        memo: currentDoc.memo || null,
        clientName: currentDoc.clientName || '',
        contactName: currentDoc.contactName || '',
        projectName: currentDoc.projectName || '',
        platform: currentDoc.platform || '',
        date: currentDoc.date || '',
        items: currentDoc.items.map((item) => ({
          id: item.id,
          name: item.name,
          quantity: item.quantity,
          unitPrice: item.unitPrice || '',
          originalPrice: item.originalPrice,
          discountPrice: item.discountPrice,
          discountAmount: item.discountAmount || '',
          ...(item.kind === 'section' && { kind: 'section' as const }),
        })),
        optionalItems: (currentDoc.optionalItems || []).map((item) => ({
          id: item.id,
          name: item.name,
          description: item.description || '',
          quantity: item.quantity || '1',
          price: item.price || '',
          payer: item.payer || '',
        })),
        notes: currentDoc.notes,
        notesMode: currentDoc.notesMode,
        freeformNotes: currentDoc.freeformNotes,
        templateVariables: currentDoc.templateVariables,
        totalMin: currentDoc.totalMin,
        totalMax: currentDoc.totalMax,
        useRange: currentDoc.useRange !== false,
        extraDiscountType: currentDoc.extraDiscountType || null,
        extraDiscountValue: currentDoc.extraDiscountValue || 0,
        depositRatio: currentDoc.depositRatio || 50,
        contactPhone: currentDoc.contactPhone || '',
        contactEmail: currentDoc.contactEmail || '',
        noContact: currentDoc.noContact || false,
        businessType: currentDoc.businessType || '',
      };

      const dbId = currentDoc.id ? parseInt(currentDoc.id) : NaN;

      if (!isNaN(dbId) && dbId > 0) {
        // Update existing document
        const result = await updateMutation.mutateAsync({
          id: dbId,
          data: payload,
        });
        if (result) {
          setCurrentDoc(dbDocToLocal(result));
        }
      } else {
        // Create new document
        const result = await createMutation.mutateAsync(payload);
        if (result) {
          setCurrentDoc(dbDocToLocal(result));
        }
      }
    } finally {
      setIsSaving(false);
    }
  }, [currentDoc, createMutation, updateMutation]);

  const loadDocument = useCallback((id: string, type: DocumentType) => {
    const list = type === 'proposal' ? proposals : estimates;
    const found = list.find((d) => d.id === id);
    if (found) {
      setCurrentDoc({
        ...found,
        items: found.items.map((item) => ({ ...item })),
        notes: [...found.notes],
        notesMode: found.notesMode || 'list',
        freeformNotes: found.freeformNotes || null,
        templateVariables: found.templateVariables || null,
      });
    }
  }, [proposals, estimates]);

  const deleteDocument = useCallback(async (id: string, type: DocumentType) => {
    const dbId = parseInt(id);
    if (isNaN(dbId)) return;
    await deleteMutation.mutateAsync({ id: dbId });
  }, [deleteMutation]);

  const addItem = useCallback(() => {
    setCurrentDoc((prev) => ({
      ...prev,
      items: [...prev.items, { id: nanoid(), name: '', quantity: '1', unitPrice: '900,000', originalPrice: '900,000', discountPrice: '', discountAmount: '' }],
    }));
  }, []);

  const removeItem = useCallback((id: string) => {
    setCurrentDoc((prev) => ({
      ...prev,
      items: prev.items.filter((item) => item.id !== id),
    }));
  }, []);

  const updateItem = useCallback((id: string, field: keyof DocumentItem, value: string) => {
    setCurrentDoc((prev) => ({
      ...prev,
      items: prev.items.map((item) => {
        if (item.id !== id) return item;
        const updated = { ...item, [field]: value };
        if (field === 'unitPrice' || field === 'quantity') {
          const price = parseFloat((updated.unitPrice || '0').replace(/,/g, ''));
          const qty = parseFloat((updated.quantity || '1').replace(/,/g, '')) || 1;
          if (!isNaN(price)) {
            updated.originalPrice = (price * qty).toLocaleString('ko-KR');
          }
        }
        return updated;
      }),
    }));
  }, []);

  const addOptionalItem = useCallback(() => {
    setCurrentDoc((prev) => ({
      ...prev,
      optionalItems: [...(prev.optionalItems || []), { id: nanoid(), name: '', description: '', quantity: '1', price: '', payer: '당사', visible: true }],
    }));
  }, []);

  const removeOptionalItem = useCallback((id: string) => {
    setCurrentDoc((prev) => ({
      ...prev,
      optionalItems: (prev.optionalItems || []).filter((item) => item.id !== id),
    }));
  }, []);

  const updateOptionalItem = useCallback((id: string, field: keyof OptionalItem, value: string) => {
    setCurrentDoc((prev) => ({
      ...prev,
      optionalItems: (prev.optionalItems || []).map((item) =>
        item.id === id ? { ...item, [field]: value } : item
      ),
    }));
  }, []);

  const toggleOptionalItemVisible = useCallback((id: string) => {
    setCurrentDoc((prev) => ({
      ...prev,
      optionalItems: (prev.optionalItems || []).map((item) =>
        item.id === id ? { ...item, visible: item.visible === false } : item
      ),
    }));
  }, []);

  const addNote = useCallback(() => {
    setCurrentDoc((prev) => ({
      ...prev,
      notes: [...prev.notes, ''],
    }));
  }, []);

  const removeNote = useCallback((index: number) => {
    setCurrentDoc((prev) => ({
      ...prev,
      notes: prev.notes.filter((_: string, i: number) => i !== index),
    }));
  }, []);

  const updateNote = useCallback((index: number, value: string) => {
    setCurrentDoc((prev) => ({
      ...prev,
      notes: prev.notes.map((note: string, i: number) => (i === index ? value : note)),
    }));
  }, []);

  const copyFromDocument = useCallback((doc: DocumentData) => {
    setCurrentDoc({
      ...doc,
      id: '',
      date: new Date().toISOString().split('T')[0],
      items: doc.items.map((item) => ({ ...item, id: nanoid() })),
      optionalItems: (doc.optionalItems || []).map((item) => ({ ...item, id: nanoid() })),
      notes: [...doc.notes],
    });
  }, []);

  const reorderNotes = useCallback((oldIndex: number, newIndex: number) => {
    setCurrentDoc((prev) => {
      const newNotes = [...prev.notes];
      const [removed] = newNotes.splice(oldIndex, 1);
      newNotes.splice(newIndex, 0, removed);
      return { ...prev, notes: newNotes };
    });
  }, []);

  const reorderItems = useCallback((oldIndex: number, newIndex: number) => {
    setCurrentDoc((prev) => {
      const newItems = [...prev.items];
      const [removed] = newItems.splice(oldIndex, 1);
      newItems.splice(newIndex, 0, removed);
      return { ...prev, items: newItems };
    });
  }, []);

  return (
    <EstimateContext.Provider
      value={{
        currentDoc,
        setCurrentDoc,
        proposals,
        estimates,
        newDocument,
        loadDraft,
        saveDocument,
        loadDocument,
        deleteDocument,
        copyFromDocument,
        isLoadingDocuments: proposalsQuery.isLoading || estimatesQuery.isLoading,
        addItem,
        removeItem,
        updateItem,
        addOptionalItem,
        removeOptionalItem,
        updateOptionalItem,
        toggleOptionalItemVisible,
        addNote,
        removeNote,
        updateNote,
        reorderNotes,
        reorderItems,
        isSaving,
      }}
    >
      {children}
    </EstimateContext.Provider>
  );
}

export function useEstimate() {
  const ctx = useContext(EstimateContext);
  if (!ctx) throw new Error('useEstimate must be used within EstimateProvider');
  return ctx;
}

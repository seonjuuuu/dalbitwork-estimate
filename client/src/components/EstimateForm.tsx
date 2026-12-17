import { useEstimate } from '@/contexts/EstimateContext';
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { nanoid } from 'nanoid';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Plus, Trash2, Save, GripVertical, Tag, StickyNote, Loader2, BookOpen, BookmarkPlus, Download, Replace, List, FileText, Variable, Boxes, Gift, Copy, Heading } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import ServiceItemPicker from '@/components/ServiceItemPicker';
import ClientAutocomplete from '@/components/ClientAutocomplete';
import CopyFromDocumentDialog from '@/components/CopyFromDocumentDialog';
import { trpc } from '@/lib/trpc';
import { useState, useRef, useEffect } from 'react';
import { toast } from 'sonner';
import type { NotesMode } from '@/lib/types';
import {
  extractVariables,
  buildVariablesMap,
  isAmountVariable,
  formatAmountWithComma,
  parseAmountString,
  calculateAmounts,
  getPresetValue,
} from '@/lib/templateVariables';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  DropdownMenuLabel,
} from '@/components/ui/dropdown-menu';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from '@/components/ui/dialog';
import { getDocTypeLabel, autoFormatNumber, parseAmount, calcTotalOriginal, calcTotalFinal, calcTotalDiscount, hasAnyDiscount, isSectionItem, calcSectionSubtotals } from '@/lib/types';
import { formatPhone } from '@/lib/utils';

// 숫자 입력 핸들러 - 입력 시 자동 콤마
function handleNumberInput(value: string, callback: (formatted: string) => void) {
  const formatted = autoFormatNumber(value);
  callback(formatted);
}

// 드래그 가능한 참고사항 아이템
function SortableNoteItem({
  id,
  index,
  note,
  onUpdate,
  onRemove,
}: {
  id: string;
  index: number;
  note: string;
  onUpdate: (index: number, value: string) => void;
  onRemove: (index: number) => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  return (
    <div ref={setNodeRef} style={style} className="flex gap-2 group">
      <button
        {...attributes}
        {...listeners}
        className="w-6 flex-shrink-0 flex items-center justify-center text-muted-foreground/40 hover:text-muted-foreground cursor-grab active:cursor-grabbing"
      >
        <GripVertical className="w-3.5 h-3.5" />
      </button>
      <span className="text-xs text-muted-foreground w-5 flex-shrink-0 pt-2.5">{index + 1}.</span>
      <textarea
        value={note}
        onChange={(e) => onUpdate(index, e.target.value)}
        rows={Math.max(1, Math.ceil(note.length / 50))}
        className="flex-1 text-sm bg-background border border-input rounded-md px-3 py-2 resize-y min-h-[36px] focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-1"
        placeholder="참고 사항 또는 계약 조항을 입력하세요..."
      />
      <button
        onClick={() => onRemove(index)}
        className="w-8 h-8 flex items-center justify-center rounded text-muted-foreground hover:text-destructive hover:bg-destructive/10 opacity-0 group-hover:opacity-100 transition-all flex-shrink-0 mt-0.5"
      >
        <Trash2 className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}

// 스마트 변수 입력 그리드 컴포넌트
function VariableInputGrid({
  detectedVariables,
  templateVariables,
  onVariableChange,
  depositRatio,
  onRatioChange,
}: {
  detectedVariables: string[];
  templateVariables: Record<string, string>;
  onVariableChange: (varName: string, value: string) => void;
  depositRatio: number;
  onRatioChange: (newRatio: number) => void;
}) {
  // 총금액 변수가 있는지 확인
  const hasTotalAmount = detectedVariables.includes('총금액');
  const hasDeposit = detectedVariables.includes('계약금');
  const hasBalance = detectedVariables.includes('잔금');
  const hasAmountCalc = hasTotalAmount && hasDeposit && hasBalance;

  // 총금액 변경 시 계약금/잔금 자동 계산
  const handleTotalAmountChange = (value: string) => {
    const formatted = formatAmountWithComma(value);
    onVariableChange('총금액', formatted ? `${formatted}원` : '');

    if (formatted) {
      const total = parseAmountString(formatted);
      const { deposit, balance } = calculateAmounts(total, depositRatio);
      if (hasDeposit) onVariableChange('계약금', deposit);
      if (hasBalance) onVariableChange('잔금', balance);
    } else {
      if (hasDeposit) onVariableChange('계약금', '');
      if (hasBalance) onVariableChange('잔금', '');
    }
  };

  // 비율 변경 시 재계산
  const handleRatioChange = (newRatio: number) => {
    onRatioChange(newRatio);
    const totalStr = templateVariables['총금액'] || '';
    const total = parseAmountString(totalStr);
    if (total > 0) {
      const { deposit, balance } = calculateAmounts(total, newRatio);
      if (hasDeposit) onVariableChange('계약금', deposit);
      if (hasBalance) onVariableChange('잔금', balance);
    }
  };

  // 금액 변수 자동 계산 그룹에 포함되는 변수들
  const autoCalcVars = hasAmountCalc ? ['총금액', '계약금', '잔금'] : [];
  // 일반 변수 (자동 계산 그룹에 포함되지 않는 변수)
  const normalVars = detectedVariables.filter((v) => !autoCalcVars.includes(v));

  return (
    <div className="space-y-4">
      {/* 일반 변수 입력 */}
      {normalVars.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {normalVars.map((varName) => {
            const preset = getPresetValue(varName);
            return (
              <div key={varName}>
                <label className="text-[11px] font-medium text-amber-800 dark:text-amber-200 mb-1 block">
                  {`{{${varName}}}`}
                  {preset && (
                    <span className="ml-1 text-[9px] text-amber-500 font-normal">기본값 적용됨</span>
                  )}
                </label>
                <Input
                  value={templateVariables[varName] || ''}
                  onChange={(e) => onVariableChange(varName, e.target.value)}
                  placeholder={preset || `${varName} 값을 입력하세요`}
                  className="bg-background text-sm h-8"
                />
              </div>
            );
          })}
        </div>
      )}

      {/* 금액 자동 계산 그룹 */}
      {hasAmountCalc && (
        <div className="p-3 bg-amber-100/50 dark:bg-amber-900/20 rounded-lg border border-amber-200/60 dark:border-amber-700/40">
          <div className="flex items-center gap-1.5 mb-3">
            <span className="text-[11px] font-semibold text-amber-800 dark:text-amber-200">금액 자동 계산</span>
            <span className="text-[9px] text-amber-600 dark:text-amber-400 bg-amber-200/60 dark:bg-amber-800/40 px-1.5 py-0.5 rounded-full">총금액 입력 시 자동 계산</span>
          </div>

          {/* 총금액 입력 */}
          <div className="mb-3">
            <label className="text-[11px] font-medium text-amber-800 dark:text-amber-200 mb-1 block">
              {`{{총금액}}`}
            </label>
            <div className="flex items-center gap-2">
              <Input
                value={templateVariables['총금액']?.replace(/원$/, '').replace(/,/g, '') || ''}
                onChange={(e) => handleTotalAmountChange(e.target.value)}
                placeholder="650000"
                className="bg-background text-sm h-8 flex-1"
                type="text"
                inputMode="numeric"
              />
              <span className="text-xs text-amber-700 dark:text-amber-300 flex-shrink-0">원</span>
            </div>
          </div>

          {/* 비율 설정 */}
          <div className="mb-3">
            <label className="text-[11px] font-medium text-amber-800 dark:text-amber-200 mb-1 block">
              계약금 / 잔금 비율
            </label>
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1 flex-1">
                <span className="text-[10px] text-amber-700 dark:text-amber-300">계약금</span>
                <Input
                  type="text"
                  inputMode="numeric"
                  value={depositRatio}
                  onChange={(e) => {
                    const digits = e.target.value.replace(/[^0-9]/g, '');
                    const num = digits === '' ? 0 : Math.min(100, Number(digits));
                    handleRatioChange(num);
                  }}
                  className="bg-background text-sm h-8 w-16 text-center"
                />
                <span className="text-[10px] text-amber-700 dark:text-amber-300">%</span>
              </div>
              <span className="text-amber-400">:</span>
              <div className="flex items-center gap-1 flex-1">
                <span className="text-[10px] text-amber-700 dark:text-amber-300">잔금</span>
                <Input
                  type="text"
                  value={100 - depositRatio}
                  readOnly
                  className="bg-muted text-sm h-8 w-16 text-center cursor-not-allowed"
                />
                <span className="text-[10px] text-amber-700 dark:text-amber-300">%</span>
              </div>
            </div>
          </div>

          {/* 계산 결과 */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] font-medium text-amber-800 dark:text-amber-200 mb-1 block">
                {`{{계약금}}`}
              </label>
              <Input
                value={templateVariables['계약금'] || ''}
                readOnly
                className="bg-muted text-sm h-8 cursor-not-allowed"
                placeholder="자동 계산"
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-amber-800 dark:text-amber-200 mb-1 block">
                {`{{잔금}}`}
              </label>
              <Input
                value={templateVariables['잔금'] || ''}
                readOnly
                className="bg-muted text-sm h-8 cursor-not-allowed"
                placeholder="자동 계산"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// 참고사항 템플릿 불러오기/저장 컴포넌트
function NoteTemplateActions({
  currentNotes,
  currentMode,
  currentFreeformNotes,
  onApplyTemplate,
}: {
  currentNotes: string[];
  currentMode: NotesMode;
  currentFreeformNotes: string | null;
  onApplyTemplate: (data: { notes: string[]; mode: NotesMode; freeformNotes: string | null }, applyMode: 'replace' | 'append') => void;
}) {
  const [saveDialogOpen, setSaveDialogOpen] = useState(false);
  const [templateName, setTemplateName] = useState('');
  const [selectedTemplate, setSelectedTemplate] = useState<{ id: number; name: string; notes: string[]; mode: string; freeformNotes: string | null } | null>(null);
  const [confirmDialogOpen, setConfirmDialogOpen] = useState(false);

  const templatesQuery = trpc.noteTemplates.list.useQuery();
  const utils = trpc.useUtils();

  const saveMutation = trpc.noteTemplates.saveFromDocument.useMutation({
    onSuccess: () => {
      utils.noteTemplates.list.invalidate();
      setSaveDialogOpen(false);
      setTemplateName('');
      toast.success('템플릿이 저장되었습니다.');
    },
    onError: () => toast.error('저장에 실패했습니다.'),
  });

  const templates = templatesQuery.data || [];

  const handleSaveAsTemplate = () => {
    if (currentMode === 'list') {
      const filteredNotes = currentNotes.filter((n) => n.trim() !== '');
      if (filteredNotes.length === 0) {
        toast.error('저장할 참고사항이 없습니다.');
        return;
      }
    } else {
      if (!currentFreeformNotes?.trim()) {
        toast.error('저장할 참고사항이 없습니다.');
        return;
      }
    }
    setSaveDialogOpen(true);
  };

  const handleConfirmSave = () => {
    if (!templateName.trim()) {
      toast.error('템플릿 이름을 입력해주세요.');
      return;
    }
    const filteredNotes = currentNotes.filter((n) => n.trim() !== '');
    saveMutation.mutate({
      name: templateName.trim(),
      notes: filteredNotes,
      mode: currentMode,
      freeformNotes: currentMode === 'freeform' ? currentFreeformNotes : null,
    });
  };

  const handleSelectTemplate = (tmpl: { id: number; name: string; notes: string[]; mode: string; freeformNotes: string | null }) => {
    setSelectedTemplate(tmpl);
    // If there are existing notes, ask for replace/append
    const hasExisting = currentMode === 'list'
      ? currentNotes.filter((n) => n.trim() !== '').length > 0
      : (currentFreeformNotes?.trim() || '').length > 0;
    if (hasExisting) {
      setConfirmDialogOpen(true);
    } else {
      const mode = (tmpl.mode || 'list') as NotesMode;
      onApplyTemplate({ notes: tmpl.notes, mode, freeformNotes: tmpl.freeformNotes }, 'replace');
      toast.success(`"${tmpl.name}" 템플릿이 적용되었습니다.`);
    }
  };

  const handleConfirmApply = (applyMode: 'replace' | 'append') => {
    if (selectedTemplate) {
      const mode = (selectedTemplate.mode || 'list') as NotesMode;
      onApplyTemplate({ notes: selectedTemplate.notes, mode, freeformNotes: selectedTemplate.freeformNotes }, applyMode);
      toast.success(
        applyMode === 'replace'
          ? `"${selectedTemplate.name}" 템플릿으로 교체되었습니다.`
          : `"${selectedTemplate.name}" 템플릿이 추가되었습니다.`
      );
    }
    setConfirmDialogOpen(false);
    setSelectedTemplate(null);
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm" className="text-xs gap-1.5">
            <BookOpen className="w-3.5 h-3.5" />
            템플릿
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          <DropdownMenuLabel className="text-xs font-semibold">템플릿 불러오기</DropdownMenuLabel>
          {templatesQuery.isLoading ? (
            <div className="flex items-center justify-center py-3">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-muted-foreground" />
            </div>
          ) : templates.length === 0 ? (
            <div className="px-2 py-3 text-xs text-muted-foreground text-center">
              저장된 템플릿이 없습니다.
            </div>
          ) : (
            templates.map((tmpl) => (
              <DropdownMenuItem
                key={tmpl.id}
                onClick={() => handleSelectTemplate(tmpl)}
                className="flex items-center gap-2 cursor-pointer"
              >
                {(tmpl.mode || 'list') === 'freeform' ? (
                  <FileText className="w-3.5 h-3.5 text-blue-500 flex-shrink-0" />
                ) : (
                  <BookOpen className="w-3.5 h-3.5 text-primary flex-shrink-0" />
                )}
                <div className="flex-1 min-w-0">
                  <p className="text-sm truncate">{tmpl.name}</p>
                  <p className="text-[10px] text-muted-foreground">
                    {(tmpl.mode || 'list') === 'freeform' ? '자유형식' : `${tmpl.notes.length}개 항목`}
                  </p>
                </div>
              </DropdownMenuItem>
            ))
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onClick={handleSaveAsTemplate}
            className="flex items-center gap-2 cursor-pointer text-primary"
          >
            <BookmarkPlus className="w-3.5 h-3.5" />
            <span className="text-sm">현재 참고사항을 템플릿으로 저장</span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      {/* Save as Template Dialog */}
      <Dialog open={saveDialogOpen} onOpenChange={setSaveDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>템플릿으로 저장</DialogTitle>
            <DialogDescription>
              현재 참고사항을 템플릿으로 저장합니다.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1.5 block">템플릿 이름</label>
              <Input
                value={templateName}
                onChange={(e) => setTemplateName(e.target.value)}
                placeholder="예: 기본 계약 조항, 아임웹 제작 약관"
                className="bg-background"
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleConfirmSave();
                }}
              />
            </div>
            <p className="text-xs text-muted-foreground">
              {currentMode === 'list'
                ? `${currentNotes.filter((n) => n.trim() !== '').length}개의 참고사항이 저장됩니다.`
                : '자유형식 참고사항이 저장됩니다.'}
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setSaveDialogOpen(false)}>
              취소
            </Button>
            <Button
              size="sm"
              onClick={handleConfirmSave}
              disabled={saveMutation.isPending}
              className="gap-1.5"
            >
              {saveMutation.isPending ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              저장
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Apply Mode Confirm Dialog */}
      <Dialog open={confirmDialogOpen} onOpenChange={setConfirmDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>템플릿 적용 방식</DialogTitle>
            <DialogDescription>
              현재 참고사항이 있습니다. 어떻게 적용하시겠습니까?
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-3 py-2">
            <Button
              variant="outline"
              onClick={() => handleConfirmApply('replace')}
              className="justify-start gap-3 h-auto py-3 px-4"
            >
              <Replace className="w-4 h-4 text-primary flex-shrink-0" />
              <div className="text-left">
                <p className="text-sm font-medium">교체하기</p>
                <p className="text-xs text-muted-foreground">현재 참고사항을 삭제하고 템플릿으로 교체합니다</p>
              </div>
            </Button>
            <Button
              variant="outline"
              onClick={() => handleConfirmApply('append')}
              className="justify-start gap-3 h-auto py-3 px-4"
            >
              <Download className="w-4 h-4 text-primary flex-shrink-0" />
              <div className="text-left">
                <p className="text-sm font-medium">추가하기</p>
                <p className="text-xs text-muted-foreground">현재 참고사항 뒤에 템플릿을 추가합니다</p>
              </div>
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

function SortableItemRow({ id, children }: { id: string; children: (dragHandleProps: React.HTMLAttributes<HTMLElement>) => React.ReactNode }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
    zIndex: isDragging ? 10 : undefined,
  };
  return (
    <div ref={setNodeRef} style={style}>
      {children({ ...attributes, ...listeners })}
    </div>
  );
}

export default function EstimateForm() {
  const {
    currentDoc,
    setCurrentDoc,
    addItem,
    removeItem,
    updateItem,
    reorderItems,
    addOptionalItem,
    removeOptionalItem,
    updateOptionalItem,
    toggleOptionalItemVisible,
    addNote,
    removeNote,
    updateNote,
    reorderNotes,
    saveDocument,
    isSaving,
  } = useEstimate();

  const docLabel = getDocTypeLabel(currentDoc.type);
  const isProposal = currentDoc.type === 'proposal';

  const isRangeManual = useRef(false);
  const prevDocId = useRef(currentDoc.id);

  if (prevDocId.current !== currentDoc.id) {
    prevDocId.current = currentDoc.id;
    isRangeManual.current = false;
  }

  // 추가 할인: currentDoc 기반 display string (로컬 상태 제거)
  const extraDiscountDisplayStr = (() => {
    const type = currentDoc.extraDiscountType;
    const val = currentDoc.extraDiscountValue || 0;
    if (!type || val <= 0) return '';
    return type === 'amount' ? val.toLocaleString('ko-KR') : String(val);
  })();

  const updateField = (field: string, value: string | number | boolean) => {
    setCurrentDoc((prev) => ({ ...prev, [field]: value }));
  };

  const utils = trpc.useUtils();
  const [servicePickerOpen, setServicePickerOpen] = useState(false);
  const [copyDialogOpen, setCopyDialogOpen] = useState(false);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const handleItemDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = currentDoc.items.findIndex((i) => i.id === active.id);
    const newIndex = currentDoc.items.findIndex((i) => i.id === over.id);
    if (oldIndex !== -1 && newIndex !== -1) reorderItems(oldIndex, newIndex);
  };

  // 여러 건을 한 문서로 묶을 때 프로젝트를 구분하는 섹션 제목 행 추가 (금액 없음, 합계에 영향 없음)
  const handleAddSection = () => {
    setCurrentDoc((prev) => {
      const sectionCount = prev.items.filter(isSectionItem).length;
      return {
        ...prev,
        items: [...prev.items, { id: nanoid(), kind: 'section', name: `${sectionCount + 1}. `, quantity: '', unitPrice: '', originalPrice: '', discountPrice: '', discountAmount: '' }],
      };
    });
  };

  const handleAddServiceItem = (item: { name: string; unitPrice: string; originalPrice: string }) => {
    setCurrentDoc((prev) => ({
      ...prev,
      items: [...prev.items, { id: nanoid(), name: item.name, quantity: '1', unitPrice: item.unitPrice, originalPrice: item.originalPrice, discountPrice: '', discountAmount: '' }],
    }));
  };

  const upsertClientMutation = trpc.clients.upsertFromDocument.useMutation({
    onSuccess: () => {
      utils.clients.list.invalidate();
    },
  });

  const upsertClientFromCurrentDoc = () => {
    const isEstimate = currentDoc.type === 'estimate';
    return upsertClientMutation.mutateAsync({
      name: currentDoc.clientName.trim(),
      contactName: currentDoc.contactName || '',
      contactPhone: currentDoc.contactPhone || '',
      contactEmail: currentDoc.contactEmail || '',
      noContact: currentDoc.noContact || false,
      isEstimate,
      ...(isEstimate && {
        contractDate: currentDoc.date || '',
        contractAmount: currentDoc.totalMin || 0,
      }),
    });
  };

  const handleSaveClient = async () => {
    if (!currentDoc.clientName.trim()) {
      toast.error('수신처(고객사명)를 입력해주세요.');
      return;
    }
    try {
      await upsertClientFromCurrentDoc();
      toast.success('고객사가 저장되었습니다.');
    } catch {
      toast.error('고객사 저장에 실패했습니다.');
    }
  };

  const handleSave = async () => {
    if (!currentDoc.clientName.trim()) {
      toast.error('수신처(고객사명)를 입력해주세요.');
      return;
    }
    try {
      await saveDocument();
      // 문서를 저장하는 시점은 곧 고객사에게 제안서/견적서가 전달되는 시점이므로 고객사 상태도 함께 진행시킴
      await upsertClientFromCurrentDoc();
      toast.success(`${docLabel}가 저장되었습니다.`);
    } catch (err) {
      toast.error('저장에 실패했습니다. 다시 시도해주세요.');
    }
  };

  // 자동 계산
  const totalOriginal = calcTotalOriginal(currentDoc.items);
  const totalFinal = calcTotalFinal(currentDoc.items);
  const totalDiscount = calcTotalDiscount(currentDoc.items);
  const showDiscount = hasAnyDiscount(currentDoc.items);
  const sectionSubtotals = calcSectionSubtotals(currentDoc.items);
  const discountPercent = totalOriginal > 0 ? Math.round((totalDiscount / totalOriginal) * 100) : 0;

  // 추가 할인 계산 (currentDoc 기반)
  const extraDiscountType = currentDoc.extraDiscountType as 'percent' | 'amount' | 'direct' | null;
  const extraDiscountValue = currentDoc.extraDiscountValue || 0;
  const baseItemAmount = showDiscount ? totalFinal : totalOriginal;
  const extraDiscountAmount = (extraDiscountType && extraDiscountType !== 'direct' && extraDiscountValue > 0)
    ? (extraDiscountType === 'percent'
        ? Math.round(baseItemAmount * extraDiscountValue / 100)
        : extraDiscountValue)
    : 0;
  const totalAfterExtraDiscount = Math.max(0, baseItemAmount - extraDiscountAmount);
  // 직접 입력 모드에서 역산된 할인 정보
  // % / 금액 할인 모드가 아닌 상태에서 totalMin이 baseItemAmount보다 작으면 직접 할인으로 처리
  const directFinalAmount = currentDoc.totalMin || 0;
  const directDiscountAmount =
    !isProposal &&
    extraDiscountType !== 'percent' &&
    extraDiscountType !== 'amount' &&
    directFinalAmount > 0 &&
    baseItemAmount > 0 &&
    directFinalAmount < baseItemAmount
      ? baseItemAmount - directFinalAmount
      : 0;
  const directDiscountPct = baseItemAmount > 0 && directDiscountAmount > 0
    ? Math.round(directDiscountAmount / baseItemAmount * 1000) / 10
    : 0;

  // 예산 범위 자동계산 (항목 변경 시, 수동 입력 시에는 덮어쓰지 않음)
  useEffect(() => {
    if (isRangeManual.current) return;
    const baseAmount = showDiscount ? totalFinal : totalOriginal;

    if (baseAmount > 0) {
      if (isProposal) {
        if (currentDoc.useRange !== false) {
          const minBudget = Math.round(baseAmount * 0.9);
          const maxBudget = Math.round(baseAmount * 1.1);
          setCurrentDoc((prev) => ({ ...prev, totalMin: minBudget, totalMax: maxBudget }));
        } else {
          setCurrentDoc((prev) => ({ ...prev, totalMin: baseAmount, totalMax: baseAmount }));
        }
      } else {
        setCurrentDoc((prev) => ({ ...prev, totalMin: baseAmount, totalMax: baseAmount }));
      }
    }
  }, [totalOriginal, totalFinal, showDiscount, isProposal, currentDoc.useRange, setCurrentDoc]);

  // 추가 할인 적용 시 최종 금액 업데이트
  useEffect(() => {
    if (isProposal) return;

    if (extraDiscountType === 'direct') {
      // 직접 입력 모드: auto-calc 방지
      isRangeManual.current = true;
      return;
    }

    if (!extraDiscountType || extraDiscountValue <= 0) {
      // 할인 없음: 기본 합계로 복원
      isRangeManual.current = false;
      const baseAmount = showDiscount ? totalFinal : totalOriginal;
      if (baseAmount > 0) {
        setCurrentDoc((prev) => {
          if (prev.totalMin === baseAmount && prev.totalMax === baseAmount) return prev;
          return { ...prev, totalMin: baseAmount, totalMax: baseAmount };
        });
      }
      return;
    }

    // % 또는 금액 모드: 할인 적용
    isRangeManual.current = true;
    setCurrentDoc((prev) => ({ ...prev, totalMin: totalAfterExtraDiscount, totalMax: totalAfterExtraDiscount }));
  }, [totalAfterExtraDiscount, extraDiscountValue, extraDiscountType, isProposal, setCurrentDoc, showDiscount, totalFinal, totalOriginal]);

  // 참고사항 원문 텍스트 (자유형식은 텍스트 그대로, 항목별 리스트는 각 항목을 합쳐서 변수 스캔)
  const currentNotesText = currentDoc.notesMode === 'freeform'
    ? (currentDoc.freeformNotes || '')
    : currentDoc.notes.join('\n');

  // 참고사항(리스트/자유형식 공통)에서 감지된 변수를 templateVariables 맵에 자동 반영
  // (신규 변수는 프리셋 적용, 더 이상 쓰이지 않는 변수는 정리)
  useEffect(() => {
    const vars = extractVariables(currentNotesText);
    setCurrentDoc((prev) => {
      if (vars.length === 0) {
        return prev.templateVariables === null ? prev : { ...prev, templateVariables: null };
      }
      const newMap = buildVariablesMap(vars, prev.templateVariables);
      const prevMap = prev.templateVariables || {};
      const prevKeys = Object.keys(prevMap);
      const newKeys = Object.keys(newMap);
      const unchanged = prevKeys.length === newKeys.length && newKeys.every((k) => newMap[k] === prevMap[k]);
      return unchanged ? prev : { ...prev, templateVariables: newMap };
    });
  }, [currentNotesText, setCurrentDoc]);

  // 참고사항(리스트/자유형식 공통)에 {{총금액}} 변수가 있으면 확정총액/계약금비율로 자동 채우기
  // (품목 합계가 아니라 currentDoc.totalMax·depositRatio를 기준으로 삼아야 추가 할인/직접입력/비율 조정 후에도 어긋나지 않음)
  useEffect(() => {
    if (isProposal) return;
    const vars = extractVariables(currentNotesText);
    if (!vars.includes('총금액')) return;
    const baseAmount = currentDoc.totalMax;
    if (!baseAmount || baseAmount <= 0) return;
    const ratio = currentDoc.depositRatio ?? 50;
    const formatted = `${baseAmount.toLocaleString('ko-KR')}원`;
    setCurrentDoc((prev) => {
      const { deposit, balance } = calculateAmounts(baseAmount, ratio);
      const totalUnchanged = (prev.templateVariables?.['총금액'] ?? '') === formatted;
      const depositUnchanged = !vars.includes('계약금') || prev.templateVariables?.['계약금'] === deposit;
      const balanceUnchanged = !vars.includes('잔금') || prev.templateVariables?.['잔금'] === balance;
      if (totalUnchanged && depositUnchanged && balanceUnchanged) return prev;
      return {
        ...prev,
        templateVariables: {
          ...(prev.templateVariables || {}),
          '총금액': formatted,
          ...(vars.includes('계약금') ? { '계약금': deposit } : {}),
          ...(vars.includes('잔금') ? { '잔금': balance } : {}),
        },
      };
    });
  }, [currentNotesText, currentDoc.totalMax, currentDoc.depositRatio, isProposal, setCurrentDoc]);

  // 참고사항 ID 생성 (인덱스 기반)
  const noteIds = currentDoc.notes.map((_: string, i: number) => `note-${i}`);

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (over && active.id !== over.id) {
      const oldIndex = noteIds.indexOf(String(active.id));
      const newIndex = noteIds.indexOf(String(over.id));
      reorderNotes(oldIndex, newIndex);
    }
  };

  // 참고사항 모드 전환
  const handleNotesMode = (mode: NotesMode) => {
    setCurrentDoc((prev) => ({ ...prev, notesMode: mode }));
  };

  // 자유형식 텍스트 업데이트 (변수 감지는 위 useEffect에서 공통 처리)
  const handleFreeformNotesChange = (value: string) => {
    setCurrentDoc((prev) => ({ ...prev, freeformNotes: value }));
  };

  // 변수 값 업데이트
  const handleVariableChange = (varName: string, value: string) => {
    setCurrentDoc((prev) => ({
      ...prev,
      templateVariables: {
        ...(prev.templateVariables || {}),
        [varName]: value,
      },
    }));
  };

  // 현재 감지된 변수 목록 (리스트/자유형식 공통)
  const detectedVariables = extractVariables(currentNotesText);

  // 템플릿 적용 핸들러 (모드 포함)
  const handleApplyTemplate = (
    data: { notes: string[]; mode: NotesMode; freeformNotes: string | null },
    applyMode: 'replace' | 'append'
  ) => {
    if (applyMode === 'replace') {
      setCurrentDoc((prev) => ({
        ...prev,
        notes: data.notes,
        notesMode: data.mode,
        freeformNotes: data.freeformNotes,
      }));
    } else {
      // append
      if (data.mode === 'freeform') {
        // 자유형식 템플릿을 추가할 때
        if (currentDoc.notesMode === 'freeform') {
          setCurrentDoc((prev) => ({
            ...prev,
            freeformNotes: (prev.freeformNotes || '') + '\n\n' + (data.freeformNotes || ''),
          }));
        } else {
          // 리스트 모드에서 자유형식 추가 → 자유형식으로 전환
          setCurrentDoc((prev) => ({
            ...prev,
            notesMode: 'freeform',
            freeformNotes: data.freeformNotes,
          }));
        }
      } else {
        // 리스트 템플릿 추가
        if (currentDoc.notesMode === 'list') {
          setCurrentDoc((prev) => ({
            ...prev,
            notes: [...prev.notes, ...data.notes],
          }));
        } else {
          // 자유형식 모드에서 리스트 추가 → 리스트로 전환
          setCurrentDoc((prev) => ({
            ...prev,
            notesMode: 'list',
            notes: data.notes,
          }));
        }
      }
    }
  };

  return (
    <div className="space-y-6">
      {/* Document Type Badge */}
      <div className="flex items-center justify-between gap-2">
        <span
          className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold ${
            isProposal
              ? 'bg-amber-100 text-amber-800 border border-amber-200'
              : 'bg-emerald-100 text-emerald-800 border border-emerald-200'
          }`}
        >
          {isProposal ? '제안서 (대략 견적)' : '견적 및 계약서 (확정 견적)'}
        </span>
        <Button
          variant="outline"
          size="sm"
          onClick={() => setCopyDialogOpen(true)}
          className="gap-1.5 h-7 text-xs text-muted-foreground"
        >
          <Copy className="w-3.5 h-3.5" />
          이전 문서 복사
        </Button>
      </div>

      <CopyFromDocumentDialog
        open={copyDialogOpen}
        onClose={() => setCopyDialogOpen(false)}
        onCopied={() => toast.success('문서를 복사했습니다. 내용을 수정 후 저장하세요.')}
      />

      {/* 내부 관리용 타이틀 & 메모 */}
      <div className="bg-card rounded-lg border border-dashed border-amber-300/60 p-5">
        <div className="flex items-center gap-2 mb-4">
          <Tag className="w-4 h-4 text-[#F7AE00]" />
          <h3 className="text-sm font-semibold text-foreground">내부 관리</h3>
          <span className="text-[10px] text-muted-foreground bg-muted px-2 py-0.5 rounded-full">PDF에 미포함</span>
        </div>
        <div className="grid grid-cols-1 gap-4 mt-3">
          <div>
            <label className="text-xs font-medium text-muted-foreground mb-1.5 block">제목 (내부 관리용)</label>
            <Input
              value={currentDoc.title || ''}
              onChange={(e) => updateField('title', e.target.value)}
              placeholder="예: 시나몬랩 홈페이지 리뉴얼 1차 제안"
              className="bg-background"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-muted-foreground mb-1.5 flex items-center gap-1">
              <StickyNote className="w-3 h-3" />
              메모 (내부 관리용)
            </label>
            <textarea
              value={currentDoc.memo || ''}
              onChange={(e) => updateField('memo', e.target.value)}
              rows={5}
              className="w-full text-sm bg-background border border-input rounded-md px-3 py-2 resize-y min-h-[120px] focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-1"
              placeholder="내부 메모를 입력하세요... (예: 담당자 연락처, 특이사항 등)"
            />
          </div>
        </div>
      </div>

      {/* Header Info */}
      <div className="bg-card rounded-lg border border-border p-5">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-semibold text-foreground section-title">기본 정보</h3>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={handleSaveClient}
            disabled={!currentDoc.clientName.trim() || upsertClientMutation.isPending}
            className="text-xs h-7 px-2 gap-1"
          >
            {upsertClientMutation.isPending ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <Plus className="w-3 h-3" />
            )}
            고객사 저장
          </Button>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-5">
          <div>
            <label className="text-xs font-medium text-muted-foreground mb-1.5 block">수신처 (고객사)</label>
            <ClientAutocomplete
              value={currentDoc.clientName}
              onChange={(v) => updateField('clientName', v)}
              onSelect={(client) => {
                updateField('clientName', client.name);
                if (client.contactName) updateField('contactName', client.contactName);
                if (client.contactPhone) updateField('contactPhone', client.contactPhone);
                if (client.contactEmail) updateField('contactEmail', client.contactEmail);
                updateField('noContact', client.noContact);
              }}
              placeholder="주식회사 OOO 귀중"
              className="bg-background"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-muted-foreground mb-1.5 block">프로젝트명</label>
            <Input
              value={currentDoc.projectName}
              onChange={(e) => updateField('projectName', e.target.value)}
              placeholder="홈페이지 리뉴얼 (국/영문)"
              className="bg-background"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-muted-foreground mb-1.5 block">플랫폼</label>
            <Input
              value={currentDoc.platform}
              onChange={(e) => updateField('platform', e.target.value)}
              placeholder="아임웹(I'mweb)"
              className="bg-background"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-muted-foreground mb-1.5 block">담당자 이름</label>
            <Input
              value={currentDoc.contactName}
              onChange={(e) => updateField('contactName', e.target.value)}
              placeholder="홍길동"
              className="bg-background"
            />
          </div>
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-medium text-muted-foreground">담당자 연락처</label>
              <label className="flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer">
                <Checkbox
                  checked={currentDoc.noContact}
                  onCheckedChange={(checked) => {
                    const isChecked = checked === true;
                    updateField('noContact', isChecked);
                    if (isChecked) {
                      updateField('contactPhone', '');
                      updateField('contactEmail', '');
                    }
                  }}
                />
                연락처 없음
              </label>
            </div>
            <Input
              value={currentDoc.contactPhone}
              onChange={(e) => updateField('contactPhone', formatPhone(e.target.value))}
              placeholder="010-1234-5678"
              className="bg-background"
              disabled={currentDoc.noContact}
            />
          </div>
          <div>
            <label className="text-xs font-medium text-muted-foreground mb-1.5 block">담당자 이메일 <span className="font-normal text-muted-foreground/70">(연락처가 없을 때 대신 입력)</span></label>
            <Input
              type="email"
              value={currentDoc.contactEmail}
              onChange={(e) => updateField('contactEmail', e.target.value)}
              placeholder="example@company.com"
              className="bg-background"
              disabled={currentDoc.noContact}
            />
          </div>
          <div>
            <label className="text-xs font-medium text-muted-foreground mb-1.5 block">발행일</label>
            <Input
              type="date"
              value={currentDoc.date}
              onChange={(e) => updateField('date', e.target.value)}
              className="bg-background"
            />
          </div>

          <div>
            <label className="text-xs font-medium text-muted-foreground mb-1.5 block">업종</label>
            <Input
              value={currentDoc.businessType}
              onChange={(e) => updateField('businessType', e.target.value)}
              placeholder="쇼핑몰, 서비스업 등"
              className="bg-background"
            />
          </div>
        </div>
      </div>

      {/* Items */}
      <div className="bg-card rounded-lg border border-border p-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
          <h3 className="text-sm font-semibold text-foreground section-title">{docLabel} 항목</h3>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => setServicePickerOpen(true)} className="text-xs gap-1.5">
              <Boxes className="w-3.5 h-3.5" />
              서비스 추가
            </Button>
            <Button variant="outline" size="sm" onClick={addItem} className="text-xs gap-1.5">
              <Plus className="w-3.5 h-3.5" />
              직접 추가
            </Button>
            <Button variant="outline" size="sm" onClick={handleAddSection} className="text-xs gap-1.5" title="여러 건을 한 문서로 묶을 때 프로젝트별로 항목을 나눕니다">
              <Heading className="w-3.5 h-3.5" />
              섹션 추가
            </Button>
          </div>
        </div>

        {/* 모바일에서 컬럼이 찌그러지지 않도록 표 전체를 가로 스크롤 컨테이너로 감쌈 */}
        <div className="overflow-x-auto -mx-1 px-1">
        {/* Table Header */}
        <div className="grid grid-cols-[16px_1.5fr_0.7fr_0.7fr_0.8fr_0.8fr_0.8fr_auto] gap-1.5 mb-2 mt-5 min-w-[760px]">
          <span />
          <span className="text-[11px] font-medium text-muted-foreground px-1">항목명</span>
          <span className="text-[11px] font-medium text-muted-foreground px-1">수량</span>
          <span className="text-[11px] font-medium text-muted-foreground px-1">단가(원)</span>
          <span className="text-[11px] font-medium text-muted-foreground px-1">정가(원)</span>
          <span className="text-[11px] font-medium text-muted-foreground px-1">할인금액(원)</span>
          <span className="text-[11px] font-medium text-muted-foreground px-1">할인가(원)</span>
          <span className="w-8" />
        </div>

        {/* Items */}
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleItemDragEnd}>
          <SortableContext items={currentDoc.items.map((i) => i.id)} strategy={verticalListSortingStrategy}>
        <div className="space-y-2">
          {currentDoc.items.map((item) => (
            <SortableItemRow key={item.id} id={item.id}>
              {(dragHandleProps) => isSectionItem(item) ? (
            <div className="flex items-center gap-1.5 group min-w-[760px] pt-3 pb-1 border-b-2 border-primary/40">
              <button
                {...dragHandleProps}
                className="cursor-grab active:cursor-grabbing text-muted-foreground/40 hover:text-muted-foreground transition-colors touch-none"
                tabIndex={-1}
              >
                <GripVertical className="w-3.5 h-3.5" />
              </button>
              <Input
                value={item.name}
                onChange={(e) => updateItem(item.id, 'name', e.target.value)}
                placeholder="섹션 제목 (예: 1. 비아크리트 홈페이지 리뉴얼)"
                className="text-sm font-semibold bg-background h-9 flex-1"
              />
              <span className="text-xs text-muted-foreground whitespace-nowrap px-2">
                소계 <span className="font-semibold text-foreground amount">{(sectionSubtotals.get(item.id) || 0).toLocaleString('ko-KR')}</span>원
              </span>
              <button
                onClick={() => removeItem(item.id)}
                title="섹션 제목 삭제 (항목은 유지)"
                className="w-8 h-8 flex items-center justify-center rounded text-muted-foreground hover:text-destructive hover:bg-destructive/10 opacity-0 group-hover:opacity-100 transition-all"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
              ) : (
            <div
              className="grid grid-cols-[16px_1.5fr_0.7fr_0.7fr_0.8fr_0.8fr_0.8fr_auto] gap-1.5 items-center group min-w-[760px]"
            >
              <button
                {...dragHandleProps}
                className="cursor-grab active:cursor-grabbing text-muted-foreground/40 hover:text-muted-foreground transition-colors touch-none"
                tabIndex={-1}
              >
                <GripVertical className="w-3.5 h-3.5" />
              </button>
              <Input
                value={item.name}
                onChange={(e) => updateItem(item.id, 'name', e.target.value)}
                placeholder="항목명"
                className="text-sm bg-background h-9"
              />
              <Input
                type="number"
                value={item.quantity}
                onChange={(e) => {
                  const newQty = e.target.value.replace(/[^0-9]/g, '');
                  updateItem(item.id, 'quantity', newQty);
                  // 수량 변경 시 정가 자동 계산 (정가 = 단가 × 수량)
                  if (item.unitPrice && newQty) {
                    const unitPrice = parseAmount(item.unitPrice);
                    const qty = parseAmount(newQty);
                    if (unitPrice > 0 && qty > 0) {
                      const newOriginalPrice = autoFormatNumber(String(unitPrice * qty));
                      updateItem(item.id, 'originalPrice', newOriginalPrice);
                    }
                  }
                }}
                placeholder="1"
                className="text-sm bg-background h-9"
                min="0"
                inputMode="numeric"
                pattern="[0-9]*"
              />
              <Input
                value={item.unitPrice || ''}
                onChange={(e) => {
                  handleNumberInput(e.target.value, (v) => {
                    updateItem(item.id, 'unitPrice', v);
                    // 단가 입력 시 정가 자동 계산 (정가 = 단가 × 수량)
                    if (v && item.quantity) {
                      const unitPrice = parseAmount(v);
                      const qty = parseAmount(item.quantity);
                      if (unitPrice > 0 && qty > 0) {
                        const newOriginalPrice = autoFormatNumber(String(unitPrice * qty));
                        updateItem(item.id, 'originalPrice', newOriginalPrice);
                      }
                    }
                  });
                }}
                placeholder="단가 (선택)"
                className="text-sm bg-background h-9 amount"
              />
              <Input
                value={item.originalPrice}
                onChange={(e) => {
                  handleNumberInput(e.target.value, (v) => {
                    // 정가 변경 시 할인가 자동 재계산
                    if (item.discountAmount) {
                      const orig = parseAmount(v);
                      const discAmt = parseAmount(item.discountAmount);
                      let discPrice = '';
                      if (orig > 0 && discAmt > 0) {
                        const result = orig - discAmt;
                        discPrice = result >= 0 ? autoFormatNumber(String(result)) : '';
                      }
                      setCurrentDoc((prev) => ({
                        ...prev,
                        items: prev.items.map((it) =>
                          it.id === item.id
                            ? { ...it, originalPrice: v, discountPrice: discPrice }
                            : it
                        ),
                      }));
                    } else {
                      updateItem(item.id, 'originalPrice', v);
                    }
                  });
                }}
                placeholder="900,000"
                className="text-sm bg-background h-9 amount"
              />
              <Input
                value={item.discountAmount || ''}
                onChange={(e) => {
                  handleNumberInput(e.target.value, (v) => {
                    // 할인금액 입력 시 할인가 자동 계산
                    setCurrentDoc((prev) => {
                      const currentItem = prev.items.find((it) => it.id === item.id);
                      if (!currentItem) return prev;
                      
                      const orig = parseAmount(currentItem.originalPrice);
                      const discAmt = parseAmount(v);
                      let discPrice = '';
                      if (orig > 0 && discAmt > 0) {
                        const result = orig - discAmt;
                        discPrice = result >= 0 ? autoFormatNumber(String(result)) : '';
                      }
                      
                      return {
                        ...prev,
                        items: prev.items.map((it) =>
                          it.id === item.id
                            ? { ...it, discountAmount: v, discountPrice: discPrice }
                            : it
                        ),
                      };
                    });
                  });
                }}
                placeholder="할인금액 (선택)"
                className="text-sm bg-background h-9 amount"
              />
              <Input
                value={item.discountPrice}
                onChange={(e) => {
                  handleNumberInput(e.target.value, (v) => {
                    // 할인가 입력 시 할인금액 자동 계산
                    const orig = parseAmount(item.originalPrice);
                    const discPrice = parseAmount(v);
                    let discAmt = '';
                    if (orig > 0) {
                      if (discPrice === 0) {
                        // 할인가가 0이면 할인금액 = 정가
                        discAmt = autoFormatNumber(String(orig));
                      } else if (discPrice > 0 && orig > discPrice) {
                        // 할인가가 정가보다 작으면 할인금액 계산
                        discAmt = autoFormatNumber(String(orig - discPrice));
                      }
                    }
                    setCurrentDoc((prev) => ({
                      ...prev,
                      items: prev.items.map((it) =>
                        it.id === item.id
                          ? { ...it, discountPrice: v, discountAmount: discAmt }
                          : it
                      ),
                    }));
                  });
                }}
                placeholder="할인가 (선택)"
                className="text-sm bg-background h-9 amount"
              />
              <button
                title="무료로 설정"
                onClick={() => {
                  const orig = parseAmount(item.originalPrice);
                  const isFree = parseAmount(item.discountAmount || '') === orig && orig > 0;
                  if (isFree) {
                    updateItem(item.id, 'discountAmount', '');
                    updateItem(item.id, 'discountPrice', '');
                  } else if (orig > 0) {
                    updateItem(item.id, 'discountAmount', item.originalPrice);
                    updateItem(item.id, 'discountPrice', '0');
                  }
                }}
                className={`w-8 h-8 flex items-center justify-center rounded transition-all opacity-0 group-hover:opacity-100 ${
                  parseAmount(item.discountAmount || '') === parseAmount(item.originalPrice) && parseAmount(item.originalPrice) > 0
                    ? 'text-emerald-500 bg-emerald-50 dark:bg-emerald-900/30 opacity-100'
                    : 'text-muted-foreground hover:text-emerald-500 hover:bg-emerald-50 dark:hover:bg-emerald-900/30'
                }`}
              >
                <Gift className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => removeItem(item.id)}
                className="w-8 h-8 flex items-center justify-center rounded text-muted-foreground hover:text-destructive hover:bg-destructive/10 opacity-0 group-hover:opacity-100 transition-all"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
              )}
            </SortableItemRow>
          ))}
        </div>
          </SortableContext>
        </DndContext>
        </div>

        {/* 자동 계산 요약 - 할인색상 골드(#F7AE00) */}
        {showDiscount && (
          <div className="mt-4 p-3 bg-[#F7AE00]/5 border border-[#F7AE00]/20 rounded-lg">
            <div className="flex items-center justify-between text-xs">
              <span className="text-muted-foreground">정가 합계</span>
              <span className="line-through text-muted-foreground amount">{totalOriginal.toLocaleString('ko-KR')}원</span>
            </div>
            <div className="flex items-center justify-between text-xs mt-1">
              <span className="text-muted-foreground font-semibold">총 할인 ({discountPercent}%)</span>
              <span className="text-muted-foreground font-semibold amount">-{totalDiscount.toLocaleString('ko-KR')}원</span>
            </div>
            <div className="flex items-center justify-between text-xs mt-1 pt-1 border-t border-muted-foreground/20">
              <span className="font-semibold text-foreground">할인 적용 금액</span>
              <span className="font-bold text-foreground amount">{totalFinal.toLocaleString('ko-KR')}원</span>
            </div>
          </div>
        )}
      </div>

      {/* Optional Items (선택사항) - 견적 합계에 포함되지 않음 */}
      <div className="bg-card rounded-lg border border-dashed border-muted-foreground/30 p-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-1">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold text-foreground section-title">선택사항</h3>
            <span className="text-[10px] font-medium text-muted-foreground bg-muted px-1.5 py-0.5 rounded-full">합계 미포함</span>
          </div>
          <Button variant="outline" size="sm" onClick={addOptionalItem} className="text-xs gap-1.5">
            <Plus className="w-3.5 h-3.5" />
            선택사항 추가
          </Button>
        </div>
        <p className="text-[11px] text-muted-foreground mb-4">
          여기 추가한 항목은 견적 합계에 포함되지 않고, 문서에는 "선택사항"으로 별도 표시됩니다.
        </p>

        {(currentDoc.optionalItems || []).length === 0 ? (
          <p className="text-xs text-muted-foreground text-center py-4">등록된 선택사항이 없습니다.</p>
        ) : (
          <div className="overflow-x-auto -mx-1 px-1 space-y-2">
            <div className="grid grid-cols-[1.3fr_1fr_0.5fr_0.8fr_0.9fr_auto_auto] gap-1.5 mb-1 min-w-[600px]">
              <span className="text-[11px] font-medium text-muted-foreground px-1">항목명</span>
              <span className="text-[11px] font-medium text-muted-foreground px-1">설명</span>
              <span className="text-[11px] font-medium text-muted-foreground px-1">수량</span>
              <span className="text-[11px] font-medium text-muted-foreground px-1">금액(원)</span>
              <span className="text-[11px] font-medium text-muted-foreground px-1">결제 주체</span>
              <span className="text-[11px] font-medium text-muted-foreground px-1 text-center">노출</span>
              <span className="w-8" />
            </div>
            {(currentDoc.optionalItems || []).map((item) => (
              <div key={item.id} className="grid grid-cols-[1.3fr_1fr_0.5fr_0.8fr_0.9fr_auto_auto] gap-1.5 items-center group min-w-[600px]">
                <Input
                  value={item.name}
                  onChange={(e) => updateOptionalItem(item.id, 'name', e.target.value)}
                  placeholder="예: SEO 설정"
                  className="text-sm bg-background h-9"
                />
                <Input
                  value={item.description}
                  onChange={(e) => updateOptionalItem(item.id, 'description', e.target.value)}
                  placeholder="설명 (선택)"
                  className="text-sm bg-background h-9"
                />
                <Input
                  value={item.quantity}
                  onChange={(e) => updateOptionalItem(item.id, 'quantity', e.target.value.replace(/[^0-9]/g, ''))}
                  placeholder="1"
                  className="text-sm bg-background h-9"
                  inputMode="numeric"
                  pattern="[0-9]*"
                />
                <Input
                  value={item.price}
                  onChange={(e) => handleNumberInput(e.target.value, (v) => updateOptionalItem(item.id, 'price', v))}
                  placeholder="금액 (선택)"
                  className="text-sm bg-background h-9 amount"
                />
                <Select value={item.payer || '당사'} onValueChange={(v) => updateOptionalItem(item.id, 'payer', v)}>
                  <SelectTrigger className="h-9 text-sm w-full min-w-0">
                    <SelectValue className="truncate" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="당사">당사 청구</SelectItem>
                    <SelectItem value="고객사">고객사 직접결제</SelectItem>
                  </SelectContent>
                </Select>
                <div className="flex items-center justify-center" title="문서(PDF)에 이 항목 노출 여부">
                  <Checkbox
                    checked={item.visible !== false}
                    onCheckedChange={() => toggleOptionalItemVisible(item.id)}
                  />
                </div>
                <button
                  onClick={() => removeOptionalItem(item.id)}
                  className="w-8 h-8 flex items-center justify-center rounded text-muted-foreground hover:text-destructive hover:bg-destructive/10 opacity-0 group-hover:opacity-100 transition-all"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Total */}
      <div className="bg-card rounded-lg border border-border p-5">
        <h3 className="text-sm font-semibold text-foreground mb-4 section-title">
          {isProposal ? '예상 총액' : '확정 총액'}
        </h3>

        <p className="text-[11px] text-muted-foreground mb-3 mt-2">
          위 항목의 합계가 자동 반영됩니다. 필요 시 직접 수정할 수 있습니다.
        </p>

        <div className="space-y-4 mt-4">
          {isProposal ? (
            <>
              <div className="p-3 bg-muted rounded-lg border border-border">
                <p className="text-xs text-muted-foreground mb-1">총합</p>
                <p className="text-lg font-bold text-foreground">{(showDiscount ? totalFinal : totalOriginal).toLocaleString('ko-KR')}원</p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  id="useRange"
                  type="checkbox"
                  checked={currentDoc.useRange !== false}
                  onChange={(e) => {
                    isRangeManual.current = false;
                    setCurrentDoc((prev) => ({ ...prev, useRange: e.target.checked }));
                  }}
                  className="w-4 h-4 accent-primary cursor-pointer"
                />
                <label htmlFor="useRange" className="text-xs text-muted-foreground cursor-pointer select-none">
                  범위 금액 사용 (최소 / 최대)
                </label>
              </div>
              {currentDoc.useRange !== false && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-medium text-muted-foreground mb-1.5 block">최소 범위 (-10%)</label>
                    <Input
                      type="text"
                      inputMode="numeric"
                      value={currentDoc.totalMin ? currentDoc.totalMin.toLocaleString('ko-KR') : ''}
                      onChange={(e) => {
                        isRangeManual.current = true;
                        const raw = e.target.value.replace(/[^0-9]/g, '');
                        updateField('totalMin', raw ? Number(raw) : 0);
                      }}
                      placeholder="2,000,000"
                      className="bg-background amount text-right"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-muted-foreground mb-1.5 block">최대 범위 (+10%)</label>
                    <Input
                      type="text"
                      inputMode="numeric"
                      value={currentDoc.totalMax ? currentDoc.totalMax.toLocaleString('ko-KR') : ''}
                      onChange={(e) => {
                        isRangeManual.current = true;
                        const raw = e.target.value.replace(/[^0-9]/g, '');
                        updateField('totalMax', raw ? Number(raw) : 0);
                      }}
                      placeholder="2,250,000"
                      className="bg-background amount text-right"
                    />
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="md:col-span-2 space-y-3">
              {/* 항목 합계 요약 (할인이 하나라도 있을 때) */}
              {(showDiscount || extraDiscountValue > 0 || directDiscountAmount > 0) && (
                <div className="p-3 bg-muted/40 rounded-lg border border-border text-xs space-y-1">
                  <div className="flex justify-between text-muted-foreground">
                    <span>항목 합계</span>
                    <span className={showDiscount ? 'line-through' : ''}>{totalOriginal.toLocaleString('ko-KR')}원</span>
                  </div>
                  {showDiscount && (
                    <div className="flex justify-between text-muted-foreground">
                      <span>항목 할인 ({discountPercent}%)</span>
                      <span>-{totalDiscount.toLocaleString('ko-KR')}원</span>
                    </div>
                  )}
                  {showDiscount && (
                    <div className="flex justify-between text-muted-foreground font-medium border-t border-border pt-1">
                      <span>소계</span>
                      <span>{totalFinal.toLocaleString('ko-KR')}원</span>
                    </div>
                  )}
                  {extraDiscountAmount > 0 && (
                    <div className="flex justify-between text-rose-600 dark:text-rose-400 font-medium">
                      <span>추가 할인 {extraDiscountType === 'percent' ? `(${extraDiscountValue}%)` : extraDiscountType === 'amount' ? `(${Math.round(extraDiscountValue / baseItemAmount * 1000) / 10}%)` : ''}</span>
                      <span>-{extraDiscountAmount.toLocaleString('ko-KR')}원</span>
                    </div>
                  )}
                  {directDiscountAmount > 0 && (
                    <div className="flex justify-between text-rose-600 dark:text-rose-400 font-medium">
                      <span>직접 할인 ({directDiscountPct}%)</span>
                      <span>-{directDiscountAmount.toLocaleString('ko-KR')}원</span>
                    </div>
                  )}
                  {(extraDiscountAmount > 0 || directDiscountAmount > 0) && (
                    <div className="flex justify-between font-bold text-foreground border-t border-border pt-1">
                      <span>최종</span>
                      <span>{(currentDoc.totalMin || 0).toLocaleString('ko-KR')}원</span>
                    </div>
                  )}
                </div>
              )}

              {/* 최종 금액 조정 */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-muted-foreground">최종 금액 조정 (선택)</label>
                  {extraDiscountType && (
                    <button
                      type="button"
                      onClick={() => {
                        setCurrentDoc((prev) => ({ ...prev, extraDiscountType: null, extraDiscountValue: 0 }));
                        isRangeManual.current = false;
                      }}
                      className="text-[11px] text-muted-foreground hover:text-foreground"
                    >
                      ✕ 초기화
                    </button>
                  )}
                </div>

                {/* 모드 토글 */}
                <div className="flex rounded-md border border-input overflow-hidden text-xs w-full">
                  {(['percent', 'amount', 'direct'] as const).map((mode, i) => {
                    const labels = { percent: '% 할인', amount: '금액 할인', direct: '직접 입력' };
                    return (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => {
                          setCurrentDoc((prev) => ({
                            ...prev,
                            extraDiscountType: prev.extraDiscountType === mode ? null : mode,
                            extraDiscountValue: 0,
                          }));
                          if (mode !== 'direct') isRangeManual.current = false;
                        }}
                        className={`flex-1 py-2 transition-colors text-center ${i > 0 ? 'border-l border-input' : ''} ${extraDiscountType === mode ? 'bg-primary text-primary-foreground' : 'bg-background text-muted-foreground hover:bg-muted'}`}
                      >
                        {labels[mode]}
                      </button>
                    );
                  })}
                </div>

                {/* % 할인 입력 */}
                {extraDiscountType === 'percent' && (
                  <div className="space-y-1">
                    <div className="flex gap-2 items-center">
                      <Input
                        type="text"
                        inputMode="numeric"
                        value={extraDiscountDisplayStr}
                        onChange={(e) => {
                          const raw = e.target.value.replace(/[^0-9]/g, '');
                          const num = raw ? parseInt(raw) : 0;
                          setCurrentDoc((prev) => ({ ...prev, extraDiscountType: 'percent', extraDiscountValue: num }));
                        }}
                        placeholder="예: 10"
                        className="bg-background amount text-right"
                      />
                      <span className="text-sm text-muted-foreground shrink-0 w-5">%</span>
                    </div>
                    {extraDiscountValue > 0 && (
                      <p className="text-[11px] text-rose-600 dark:text-rose-400">
                        -{extraDiscountAmount.toLocaleString('ko-KR')}원 할인 →{' '}
                        <strong>최종 {totalAfterExtraDiscount.toLocaleString('ko-KR')}원</strong>
                      </p>
                    )}
                  </div>
                )}

                {/* 금액 할인 입력 */}
                {extraDiscountType === 'amount' && (
                  <div className="space-y-1">
                    <div className="flex gap-2 items-center">
                      <Input
                        type="text"
                        inputMode="numeric"
                        value={extraDiscountDisplayStr}
                        onChange={(e) => {
                          const raw = e.target.value.replace(/[^0-9]/g, '');
                          const num = raw ? parseInt(raw) : 0;
                          setCurrentDoc((prev) => ({ ...prev, extraDiscountType: 'amount', extraDiscountValue: num }));
                        }}
                        placeholder="예: 100,000"
                        className="bg-background amount text-right"
                      />
                      <span className="text-sm text-muted-foreground shrink-0 w-5">원</span>
                    </div>
                    {extraDiscountValue > 0 && baseItemAmount > 0 && (
                      <p className="text-[11px] text-rose-600 dark:text-rose-400">
                        {Math.round(extraDiscountValue / baseItemAmount * 1000) / 10}% 할인 →{' '}
                        <strong>최종 {totalAfterExtraDiscount.toLocaleString('ko-KR')}원</strong>
                      </p>
                    )}
                  </div>
                )}

                {/* 직접 입력 */}
                {extraDiscountType === 'direct' && (
                  <div className="space-y-1">
                    <Input
                      type="text"
                      value={currentDoc.totalMin ? currentDoc.totalMin.toLocaleString('ko-KR') : ''}
                      onChange={(e) => {
                        const raw = e.target.value.replace(/[^0-9]/g, '');
                        const val = raw ? Number(raw) : 0;
                        if (val <= 0) {
                          // 값 지웠을 때 항목 합계로 복원
                          isRangeManual.current = false;
                          const base = showDiscount ? totalFinal : totalOriginal;
                          updateField('totalMin', base);
                          updateField('totalMax', base);
                          if (detectedVariables.includes('총금액')) {
                            handleVariableChange('총금액', base ? `${base.toLocaleString('ko-KR')}원` : '');
                            const { deposit, balance } = calculateAmounts(base, currentDoc.depositRatio ?? 50);
                            if (detectedVariables.includes('계약금')) handleVariableChange('계약금', deposit);
                            if (detectedVariables.includes('잔금')) handleVariableChange('잔금', balance);
                          }
                        } else {
                          isRangeManual.current = true;
                          updateField('totalMin', val);
                          updateField('totalMax', val);
                          if (detectedVariables.includes('총금액')) {
                            handleVariableChange('총금액', `${val.toLocaleString('ko-KR')}원`);
                            const { deposit, balance } = calculateAmounts(val, currentDoc.depositRatio ?? 50);
                            if (detectedVariables.includes('계약금')) handleVariableChange('계약금', deposit);
                            if (detectedVariables.includes('잔금')) handleVariableChange('잔금', balance);
                          }
                        }
                      }}
                      placeholder={baseItemAmount > 0 ? baseItemAmount.toLocaleString('ko-KR') : '2,125,000'}
                      className="bg-background amount text-right"
                    />
                    {directDiscountAmount > 0 && (
                      <p className="text-[11px] text-rose-600 dark:text-rose-400">
                        항목 합계 {baseItemAmount.toLocaleString('ko-KR')}원 대비{' '}
                        <strong>-{directDiscountAmount.toLocaleString('ko-KR')}원 할인 ({directDiscountPct}%)</strong>
                      </p>
                    )}
                    {directFinalAmount > 0 && baseItemAmount > 0 && directFinalAmount > baseItemAmount && (
                      <p className="text-[11px] text-blue-600 dark:text-blue-400">
                        항목 합계 {baseItemAmount.toLocaleString('ko-KR')}원 대비{' '}
                        <strong>+{(directFinalAmount - baseItemAmount).toLocaleString('ko-KR')}원 추가</strong>
                      </p>
                    )}
                  </div>
                )}

                {/* 모드 미선택: 자동 계산된 최종 금액 표시 */}
                {!extraDiscountType && (
                  <p className="text-[11px] text-muted-foreground">
                    현재 최종 확정 금액:{' '}
                    <strong className="text-foreground">{(currentDoc.totalMin || 0).toLocaleString('ko-KR')}원</strong>
                    {' '}(항목 합계 자동 계산)
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Notes Section with Mode Toggle */}
      <div className="bg-card rounded-lg border border-border p-5">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-semibold text-foreground section-title">참고 사항</h3>
          <div className="flex items-center gap-2">
            <NoteTemplateActions
              currentNotes={currentDoc.notes}
              currentMode={currentDoc.notesMode}
              currentFreeformNotes={currentDoc.freeformNotes}
              onApplyTemplate={handleApplyTemplate}
            />
            {currentDoc.notesMode === 'list' && (
              <Button variant="outline" size="sm" onClick={addNote} className="text-xs gap-1.5">
                <Plus className="w-3.5 h-3.5" />
                추가
              </Button>
            )}
          </div>
        </div>

        {/* Mode Toggle Tabs */}
        <div className="flex gap-1 p-1 bg-muted rounded-lg mb-4">
          <button
            onClick={() => handleNotesMode('list')}
            className={`flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-all ${
              currentDoc.notesMode === 'list'
                ? 'bg-background text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <List className="w-3.5 h-3.5" />
            항목별 (리스트)
          </button>
          <button
            onClick={() => handleNotesMode('freeform')}
            className={`flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-all ${
              currentDoc.notesMode === 'freeform'
                ? 'bg-background text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            자유형식 (계약서)
          </button>
        </div>

        {/* List Mode */}
        {currentDoc.notesMode === 'list' && (
          <>
            <p className="text-[11px] text-muted-foreground mb-3">
              드래그하여 순서를 변경할 수 있습니다. 계약 조항, 작업 범위, 결제 조건 등을 자유롭게 입력하세요.
              {' '}<code className="bg-muted px-1 rounded">{`{{변수명}}`}</code>을 사용하면 문서마다 다른 값으로 치환할 수 있습니다.
            </p>
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={handleDragEnd}
            >
              <SortableContext items={noteIds} strategy={verticalListSortingStrategy}>
                <div className="space-y-3">
                  {currentDoc.notes.map((note: string, idx: number) => (
                    <SortableNoteItem
                      key={noteIds[idx]}
                      id={noteIds[idx]}
                      index={idx}
                      note={note}
                      onUpdate={updateNote}
                      onRemove={removeNote}
                    />
                  ))}
                </div>
              </SortableContext>
            </DndContext>
          </>
        )}

        {/* Freeform Mode */}
        {currentDoc.notesMode === 'freeform' && (
          <>
            <p className="text-[11px] text-muted-foreground mb-3">
              계약서 조항처럼 자유롭게 작성하세요. <strong>**굵은 글씨**</strong> 표기를 사용하면 PDF에서 굵게 표시됩니다.
            </p>
            <textarea
              value={currentDoc.freeformNotes || ''}
              onChange={(e) => handleFreeformNotesChange(e.target.value)}
              rows={16}
              className="w-full text-sm bg-background border border-input rounded-md px-4 py-3 resize-y min-h-[200px] focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-1 leading-relaxed"
              placeholder={`제 1조 (계약의 성립 및 효력 발생)\n\n1. 계약자는 계약서 내용을 확인하고 **계약금(총 제작비의 50%)**을 입금함으로써 본 계약 및 서비스 약관에 동의한 것으로 간주합니다.\n2. 계약금이 입금된 시점부터 본 계약의 효력이 발생합니다.\n\n제2조 (제작 및 진행 절차)\n\n1. 계약금 입금 후 홈페이지 제작을 착수합니다.`}
            />
            <p className="text-[10px] text-muted-foreground mt-2">
              팁: 조항 제목(예: 제1조, 제2조)은 자동으로 굵게 표시됩니다. 추가로 <code className="bg-muted px-1 rounded">**텍스트**</code>로 감싸면 해당 부분도 굵게 표시됩니다.
              {' '}<code className="bg-muted px-1 rounded">{`{{변수명}}`}</code>을 사용하면 문서마다 다른 값으로 치환할 수 있습니다.
            </p>
          </>
        )}

        {/* 변수 입력 UI (리스트/자유형식 공통) */}
        {detectedVariables.length > 0 && (
          <div className="mt-4 p-4 bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800 rounded-lg">
            <div className="flex items-center gap-2 mb-3">
              <Variable className="w-4 h-4 text-amber-600" />
              <h4 className="text-xs font-semibold text-amber-800 dark:text-amber-200">변수 입력</h4>
              <span className="text-[10px] text-amber-600 dark:text-amber-400 bg-amber-100 dark:bg-amber-900/40 px-1.5 py-0.5 rounded-full">
                {detectedVariables.length}개 감지됨
              </span>
            </div>
            <p className="text-[10px] text-amber-700 dark:text-amber-300 mb-3">
              아래 변수에 값을 입력하면 미리보기와 PDF에서 자동으로 치환됩니다.
            </p>
            <VariableInputGrid
              detectedVariables={detectedVariables}
              templateVariables={currentDoc.templateVariables || {}}
              onVariableChange={handleVariableChange}
              depositRatio={currentDoc.depositRatio ?? 50}
              onRatioChange={(newRatio) => setCurrentDoc((prev) => ({ ...prev, depositRatio: newRatio }))}
            />
          </div>
        )}
      </div>

      {/* Save Button */}
      <div className="flex justify-end">
        <Button
          onClick={handleSave}
          disabled={isSaving}
          className="gap-2 bg-primary text-primary-foreground hover:bg-primary/90"
        >
          {isSaving ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Save className="w-4 h-4" />
          )}
          {isSaving ? '저장 중...' : '저장하기'}
        </Button>
      </div>

      <ServiceItemPicker
        isOpen={servicePickerOpen}
        onClose={() => setServicePickerOpen(false)}
        onSelect={handleAddServiceItem}
      />

    </div>
  );
}

export type DocumentType = 'proposal' | 'estimate';

export interface DocumentItem {
  id: string;
  name: string;
  quantity: string;
  unitPrice?: string; // 단가 (선택사항)
  originalPrice: string; // 정가 (아수)
  discountPrice: string; // 할인가 (선택, 비어있으면 정가가 최종 금액)
  discountAmount: string; // 할인금액 (선택, 입력 시 할인가 자동 계산)
  // 'section'이면 금액 없는 섹션 제목 행 (여러 건을 한 문서로 묶을 때 프로젝트 구분용). 금액 필드는 비워둠
  kind?: 'section';
}

export type NotesMode = 'list' | 'freeform';

export interface DocumentData {
  id?: string;
  type: DocumentType;
  title: string;        // 내부 관리용 타이틀 (PDF 미노출)
  memo: string;         // 내부 관리용 메모 (PDF 미노출)
  clientName: string;   // 수신처 (고객사)
  contactName: string;  // 담당자 이름
  projectName: string;
  platform: string;
  date: string;
  items: DocumentItem[];
  notes: string[];
  notesMode: NotesMode;
  freeformNotes: string | null;
  templateVariables: Record<string, string> | null;
  totalMin: number;
  totalMax: number;
  useRange: boolean;
  extraDiscountType?: 'percent' | 'amount' | 'direct' | null;
  extraDiscountValue?: number;
  depositRatio?: number; // 계약금 비율(%), 참고사항 {{계약금}}/{{잔금}} 자동계산에 사용
  contactPhone: string; // 담당자 번호
  contactEmail: string; // 담당자 이메일 (연락처 대안, 핸드폰 번호가 없는 고객용)
  noContact: boolean; // 연락처(번호/이메일) 자체가 없는 고객. PDF에서 연락처 줄을 아예 생략
  businessType: string; // 업종
  optionalItems: OptionalItem[]; // 선택사항
  depositPaidDate?: string; // 계약금 입금일 (YYYY-MM-DD)
  finalPaidDate?: string; // 잔금 입금일 (YYYY-MM-DD)
  signToken?: string | null; // 고객 서명 요청 링크 토큰
  signedAt?: string | null; // 서명 완료 시각
  signerName?: string | null; // 서명인 이름
  signatureDataUrl?: string | null; // 서명 이미지(PNG data URL)
  createdAt?: string;
  updatedAt?: string;
}

export interface OptionalItem {
  id: string;
  name: string;
  description: string;
  quantity: string;
  price: string;
  payer: string;
  visible?: boolean; // 문서(PDF)에 이 항목을 노출할지 여부. 미지정(undefined)이면 노출로 취급
}

// 콤마 제거하고 숫자만 추출
export function stripCommas(str: string): string {
  return str.replace(/,/g, '');
}

// 숫자를 콤마 포맷으로 변환
export function formatWithCommas(value: string | number): string {
  if (typeof value === 'number') {
    return value.toLocaleString('ko-KR');
  }
  const cleaned = String(value).replace(/,/g, '');
  if (/[^0-9]/.test(cleaned)) return String(value);
  const num = parseInt(cleaned);
  if (isNaN(num)) return String(value);
  return num.toLocaleString('ko-KR');
}

// 숫자 입력 시 콤마 자동 포맷
export function autoFormatNumber(input: string): string {
  const digits = input.replace(/[^0-9]/g, '');
  if (!digits) return '';
  const num = parseInt(digits);
  if (isNaN(num)) return '';
  return num.toLocaleString('ko-KR');
}

// 문자열에서 숫자만 추출
export function parseAmount(str: string): number {
  if (!str) return 0;
  const cleaned = str.replace(/약/g, '').replace(/\s/g, '');
  const parts = cleaned.split('~');
  const numStr = parts[0].replace(/,/g, '');
  return parseInt(numStr) || 0;
}

export function isSectionItem(item: Pick<DocumentItem, 'kind'>): boolean {
  return item.kind === 'section';
}

// 섹션 제목 행 id → 그 섹션에 속한 항목(다음 섹션 제목 전까지)의 최종 금액 합계
export function calcSectionSubtotals(items: DocumentItem[]): Map<string, number> {
  const subtotals = new Map<string, number>();
  let currentSectionId: string | null = null;
  for (const item of items) {
    if (isSectionItem(item)) {
      currentSectionId = item.id;
      subtotals.set(item.id, 0);
    } else if (currentSectionId) {
      subtotals.set(currentSectionId, (subtotals.get(currentSectionId) || 0) + getItemFinalPrice(item));
    }
  }
  return subtotals;
}

// 항목의 최종 금액 (할인가가 있으면 할인가, 없으면 정가)
export function getItemFinalPrice(item: DocumentItem): number {
  if (isSectionItem(item)) return 0;
  const discountPrice = parseAmount(item.discountPrice);
  // 할인가가 0이면 0 반환 (무료)
  if (discountPrice === 0 && item.discountPrice) return 0;
  // 할인가가 있으면 할인가 반환
  if (discountPrice > 0) return discountPrice;
  // 할인가가 없으면 정가 반환
  return parseAmount(item.originalPrice);
}

// 항목들의 정가 합계 계산
export function calcTotalOriginal(items: DocumentItem[]): number {
  return items.reduce((sum, item) => sum + parseAmount(item.originalPrice), 0);
}

// 항목들의 최종 금액 합계 계산
export function calcTotalFinal(items: DocumentItem[]): number {
  return items.reduce((sum, item) => sum + getItemFinalPrice(item), 0);
}

// 총 할인 금액 계산
export function calcTotalDiscount(items: DocumentItem[]): number {
  return items.reduce((sum, item) => {
    const discountAmount = parseAmount(item.discountAmount || '');
    return sum + discountAmount;
  }, 0);
}

// 할인이 존재하는지 확인
export function hasAnyDiscount(items: DocumentItem[]): boolean {
  return items.some(item => {
    const discountAmount = parseAmount(item.discountAmount || '');
    return discountAmount > 0;
  });
}

export const proposalNotes = [
  '본 견적은 대략적인 예상 금액이며, 상세 기획 협의 후 확정됩니다.',
  '아임웹 결제 비용은 고객사 별도 결제 사항입니다.',
  '이미지 및 콘텐츠 소스(텍스트, 로고, 제품사진 등)는 고객사 제공 기준입니다.',
];

export const estimateNotes = [
  '본 견적서의 금액은 확정 금액이며, 추가 작업 발생 시 별도 협의합니다.',
  '아임웹 결제 비용은 고객사 별도 결제 사항입니다.',
  '이미지 및 콘텐츠 소스(텍스트, 로고, 제품사진 등)는 고객사 제공 기준입니다.',
  '매출증빙: 현금영수증 발행',
];

export const defaultProposal: DocumentData = {
  type: 'proposal',
  title: '',
  memo: '',
  clientName: '',
  contactName: '',
  projectName: '',
  platform: "아임웹(I'mweb)",
  date: new Date().toISOString().split('T')[0],
  items: [
    { id: '1', name: '메인 페이지 (국문, 5섹션 기준)', quantity: '1', unitPrice: '900,000', originalPrice: '900,000', discountPrice: '', discountAmount: '' },
    { id: '2', name: '서브 페이지 (국문)', quantity: '1', unitPrice: '150,000', originalPrice: '150,000', discountPrice: '', discountAmount: '' },
  ],
  notes: proposalNotes,
  notesMode: 'list',
  freeformNotes: null,
  templateVariables: null,
  totalMin: 0,
  totalMax: 0,
  useRange: true,
  extraDiscountType: null,
  extraDiscountValue: 0,
  depositRatio: 50,
  contactPhone: '',
  contactEmail: '',
  noContact: false,
  businessType: '',
  optionalItems: [],
};

export const defaultEstimate: DocumentData = {
  type: 'estimate',
  title: '',
  memo: '',
  clientName: '',
  contactName: '',
  projectName: '',
  platform: "아임웹(I'mweb)",
  date: new Date().toISOString().split('T')[0],
  items: [
    { id: '1', name: '메인 페이지 (국문, 5섹션 기준)', quantity: '1', unitPrice: '900,000', originalPrice: '900,000', discountPrice: '', discountAmount: '' },
    { id: '2', name: '서브 페이지 (국문)', quantity: '1', unitPrice: '150,000', originalPrice: '150,000', discountPrice: '', discountAmount: '' },
  ],
  notes: estimateNotes,
  notesMode: 'list',
  freeformNotes: null,
  templateVariables: null,
  totalMin: 0,
  totalMax: 0,
  useRange: true,
  extraDiscountType: null,
  extraDiscountValue: 0,
  depositRatio: 50,
  contactPhone: '',
  contactEmail: '',
  noContact: false,
  businessType: '',
  optionalItems: [],
};

export function getDocTypeLabel(type: DocumentType): string {
  return type === 'proposal' ? '제안서' : '견적 및 계약서';
}

export function getDocTypeSubtitle(type: DocumentType): string {
  return type === 'proposal' ? '( 예상 견적 )' : '( 확정 견적 )';
}

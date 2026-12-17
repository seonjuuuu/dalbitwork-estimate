import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { ENV } from "./_core/env";

const draftSchema = z.object({
  projectName: z.string().describe("프로젝트/사이트명. 문의 내용에서 유추. 불명확하면 빈 문자열."),
  platform: z.string().describe("제작 플랫폼(예: 아임웹(I'mweb), 카페24, 워드프레스). 언급 없으면 \"아임웹(I'mweb)\"."),
  businessType: z.string().describe("고객사 업종. 불명확하면 빈 문자열."),
  items: z
    .array(
      z.object({
        serviceItemName: z.string().describe("서비스 품목표에 있는 name과 정확히 동일한 값"),
        quantity: z.number().int().min(1),
        sectionTitle: z.string().describe("문의에 별도 프로젝트가 2건 이상일 때 이 항목이 속한 프로젝트의 섹션 제목(예: \"1. 비아크리트 홈페이지 리뉴얼\"). 1건이면 빈 문자열."),
      })
    )
    .describe("견적 합계에 포함되는 필수 품목 목록 (패키지 1개 등). customItems를 채웠다면 반드시 빈 배열."),
  customItems: z
    .array(
      z.object({
        name: z.string().describe("문의 내용에 적힌 항목명 그대로 (괄호 속 설명 포함, 예: \"일반 페이지 6개 (회사소개·제품·적용분야)\")"),
        quantity: z.number().int().min(1).describe("문의에 단가×수량이 따로 적혀 있지 않으면 1"),
        lineTotal: z.number().int().min(0).describe("이 항목의 합계 금액(원, 숫자만). 문의에 적힌 금액 그대로"),
        sectionTitle: z.string().describe("문의에 별도 프로젝트가 2건 이상일 때 이 항목이 속한 프로젝트의 섹션 제목(예: \"1. 비아크리트 홈페이지 리뉴얼\"). 1건이면 빈 문자열."),
      })
    )
    .describe("문의 내용에 항목별 금액이 이미 적혀 있을 때만 채우는 품목 목록. 서비스 품목표와 무관하게 적힌 그대로 옮김. 그 외에는 빈 배열."),
  statedTotal: z
    .number()
    .int()
    .nullable()
    .describe("문의 내용에 총 견적금액이 명시돼 있으면 그 금액(원, 숫자만). 여러 건이고 각각 총액이 있으면 그 합. 없으면 null."),
  optionalItems: z
    .array(
      z.object({
        serviceItemName: z.string().describe("서비스 품목표에 있는 name과 정확히 동일한 값"),
      })
    )
    .describe("견적 합계에는 포함되지 않는 선택 부가서비스 목록 (예: SEO 등록). 문의 내용과 명확히 관련 있을 때만 포함."),
  notes: z.array(z.string()).describe("이 프로젝트에 특화된 참고사항 문장 목록 (가격 정책 관련 일반 안내는 제외)"),
  summary: z.string().describe("담당자에게 보여줄 1~2문장 요약: 왜 이 품목들을 골랐는지"),
});

export type EstimateDraftResult = z.infer<typeof draftSchema>;

const siteStructureSchema = z.object({
  menuStructure: z
    .array(
      z.object({
        label: z.string().describe("메뉴명 (예: Home, About, Services)"),
        subItems: z.array(z.string()).describe("하위 메뉴 또는 페이지 내 주요 섹션 목록. 없으면 빈 배열."),
      })
    )
    .describe("대략적인 사이트 메뉴 구성 (1depth 메뉴 + 하위 섹션)"),
  questions: z
    .array(z.string())
    .describe("구성안을 확정하기 위해 고객에게 반드시 확인해야 할 질문 목록. 상담 내용에 이미 답이 있는 것은 제외."),
  summary: z.string().describe("담당자에게 보여줄 1~2문장 요약"),
});

export type SiteStructureResult = z.infer<typeof siteStructureSchema>;

export interface ServiceItemInfo {
  name: string;
  description: string;
  unitPrice: string;
  category: string;
}

let client: Anthropic | null = null;

function getClient(): Anthropic {
  if (!client) {
    if (!ENV.anthropicApiKey) {
      throw new Error("ANTHROPIC_API_KEY가 설정되지 않았습니다. .env를 확인해주세요.");
    }
    client = new Anthropic({ apiKey: ENV.anthropicApiKey });
  }
  return client;
}

export async function generateEstimateDraft(
  inquiryText: string,
  serviceItems: ServiceItemInfo[],
  docType: "proposal" | "estimate"
): Promise<EstimateDraftResult> {
  const catalogText = serviceItems
    .map(i => `- ${i.name} | 단가: ${i.unitPrice || "미기재"} | 분류: ${i.category || "-"} | 설명: ${i.description || "-"}`)
    .join("\n");

  const docLabel = docType === "proposal" ? "제안서" : "견적서";

  const response = await getClient().messages.parse({
    model: "claude-opus-4-8",
    max_tokens: 4096,
    output_config: {
      format: zodOutputFormat(draftSchema),
    },
    messages: [
      {
        role: "user",
        content: `당신은 웹 에이전시 "달빛워크"의 ${docLabel} 초안을 작성하는 영업 보조입니다.
아래 "고객 문의 내용"을 분석해서 ${docLabel} 초안에 필요한 정보를 추출하세요.

# 먼저 판단 1: 별도 프로젝트가 2건 이상인가?
문의 내용에 서로 다른 사이트/프로젝트가 2건 이상 있으면(예: 견적 두 건을 함께 붙여넣음, "홈페이지 리뉴얼이랑 쇼핑몰도 따로 만들고 싶어요") 한 문서 안에서 프로젝트별 섹션으로 나눕니다.
- 각 항목의 sectionTitle에 "1. 프로젝트명", "2. 프로젝트명" 형식의 섹션 제목을 넣고, 같은 프로젝트 항목은 모두 같은 제목을 쓰세요. 항목은 섹션 순서대로 나열하세요.
- 아래의 패키지 규칙(패키지 정확히 1개, 추가 페이지 계산 등)은 프로젝트마다 각각 적용합니다. 즉 프로젝트별로 패키지 1개씩입니다.
- projectName은 "A + B"처럼 두 프로젝트명을 합쳐서 쓰세요.
- 한 사이트 안의 여러 페이지·기능은 별도 프로젝트가 아닙니다. 애매하면 1건으로 보고 sectionTitle은 모두 빈 문자열로 두세요.

# 먼저 판단 2: 항목별 금액이 이미 적혀 있는가?
문의 내용이 이미 작성된 견적처럼 "항목명 + 금액"이 여러 줄 적혀 있다면(예: "메인 페이지 디자인 1,000,000원"), 아래 "견적 정책"의 패키지/품목표 규칙은 적용하지 말고 다음을 따르세요.
- 적힌 항목을 하나도 빠짐없이, 적힌 순서와 이름·금액 그대로 customItems에 넣으세요. 금액을 바꾸거나 품목표 품목으로 바꾸지 마세요.
- 붙여넣은 견적이 ①/②, 1./2., 구분선(━━━) 등으로 여러 프로젝트 블록으로 나뉘어 있으면 위 "판단 1"에 따라 각 항목의 sectionTitle에 그 블록의 프로젝트명을 "1. 홈페이지 리뉴얼", "2. 랜딩페이지" 형식으로 넣으세요. 총액 아래에 적힌 프로젝트별 금액 요약(예: "- 홈페이지 리뉴얼 : 3,600,000원")은 항목이 아니므로 customItems에 넣지 마세요. 금액 없이 '기본 포함'처럼 적힌 줄도 항목이 아니라 notes로 옮기세요.
- items와 optionalItems는 빈 배열로 두세요.
- 총 견적금액이 적혀 있으면 statedTotal에 넣으세요. 붙여넣기 과정에서 섞인 듯한 의미 없는 조각(예: 항목명 없이 금액만 있는 줄, 앞 내용과 중복된 일부 문구)은 항목으로 넣지 말고, customItems 합계가 statedTotal과 일치하는지 확인하세요.
- 제작 기간, 결제 조건(예: 계약금 50%·잔금 50%), 부가세·매출증빙 방식, 포함/불포함 사항(예: 약관 기본 포함) 같은 조건은 notes에 한 줄씩 옮기세요. 단, 고객사가 직접 결제하는 아임웹 요금제·도메인 비용 안내는 시스템이 따로 넣으므로 notes에 넣지 마세요.
- projectName은 견적 제목에서 고객사명을 뺀 사업명(예: "홈페이지 리뉴얼")으로, platform은 적힌 플랫폼으로 하세요.
항목별 금액이 적혀 있지 않은 일반 문의라면 customItems는 빈 배열, statedTotal은 null로 두고 아래 정책을 따르세요.

# 견적 정책 (반드시 준수)
- 서비스 품목표에서 분류(category)가 "패키지"인 항목은 홈페이지 제작 패키지 상품입니다. 문의 내용에 가장 적합한 패키지를 **정확히 1개만** 고르세요(프로젝트가 2건 이상이면 프로젝트마다 1개). 한 프로젝트에 여러 패키지를 동시에 넣지 마세요. 패키지 항목의 quantity는 항상 1입니다.
  - 결제/장바구니 기능이 필요하면 "쇼핑몰" 패키지를 고려하세요. 쇼핑몰 패키지는 최소 80만원부터 시작하는 상품입니다.
  - 페이지 수가 많거나(메뉴 5개 이상) 구성이 복잡하면 "베이직"을, 단순 소개 위주 1페이지면 "랜딩페이지"를, 고급스러운 반응형 풀 구성이면 "프리미엄"을 고려하세요.
  - 문의만으로 패키지 선택이 애매하면 가장 근접한 패키지 1개를 선택하고, 그 이유를 notes에 한 줄로 남기세요.
- 분류가 "패키지"가 아닌 품목은 문의 내용과 명확히 관련 있을 때만 optionalItems에 넣으세요(items에는 넣지 마세요). 관련성이 애매하면 아예 넣지 마세요. 단, "SEO 등록"은 시스템이 별도로 항상 선택사항에 추가하므로 직접 넣지 마세요.
- 페이지 수(추가 메뉴/서브페이지)가 선택한 패키지의 기본 제공 페이지 수(각 패키지 설명 참고)를 명백히 초과하고, 초과 페이지 수를 문의 내용에서 명확히 셀 수 있는 경우에만: items에 "추가 페이지"를 quantity=초과 페이지 수로 추가하세요(페이지당 15만원, 서비스 품목표의 단가를 그대로 사용). 초과 페이지 수가 애매하면 추가하지 말고 notes에 "정확한 페이지 수는 상담 후 확정됩니다"처럼만 안내하세요.
- 페이지 수가 아닌 다른 범위 초과(섹션 수, 별도 인터랙션·애니메이션 등)는 가격을 임의로 산정하지 말고, notes에 "정확한 범위와 추가 비용은 상담 후 별도 확정됩니다"처럼 안내만 하세요.
- items와 optionalItems의 serviceItemName은 반드시 아래 "서비스 품목표"에 있는 이름과 정확히 동일해야 합니다. 표에 없는 서비스는 절대 만들지 마세요.
- 도메인/호스팅/SSL 비용 안내와 SEO 등록은 시스템이 별도로 항상 표시하므로 notes에 다시 언급하지 마세요. notes에는 파비콘 무료 포함 안내와, 이 프로젝트에 특화된 참고사항만 간결하게 남기세요.
- platform은 문의에 언급이 없으면 "아임웹(I'mweb)"으로 하세요.

# 서비스 품목표
${catalogText || "(등록된 품목 없음)"}

# 고객 문의 내용
${inquiryText}`,
      },
    ],
  });

  if (response.stop_reason === "refusal") {
    throw new Error("AI가 이 요청을 처리할 수 없습니다. 문의 내용을 확인해주세요.");
  }
  if (!response.parsed_output) {
    throw new Error("AI 응답을 해석하지 못했습니다. 다시 시도해주세요.");
  }
  return response.parsed_output;
}

const quickEstimateReplySchema = z.object({
  replyText: z
    .string()
    .describe(
      "고객에게 그대로 복사해서 보낼 수 있는 짧은 답장 메시지. 정중한 인사말로 시작해서, 문의 내용 기준으로 대략적인 가격대(예: \"약 250~350만원 정도\")를 안내하고, 정확한 견적은 상담을 통해 확정된다는 안내로 짧게 마무리. 문자/카톡으로 보낼 메시지이므로 이메일보다 짧고 편안한 말투로, 5문장 이내. 서명(이름·직함·연락처)은 절대 쓰지 마세요."
    ),
  priceRangeLabel: z.string().describe("가격대만 짧게 뽑은 값 (예: \"약 250~350만원\"). 담당자 화면에 참고용으로 표시."),
});

export type QuickEstimateReplyResult = z.infer<typeof quickEstimateReplySchema>;

/** 정식 상담 없이 고객이 가볍게 견적을 물어볼 때, 서비스 품목표 기준 대략적인 가격대를 담은 짧은 답장 문구를 AI로 생성 */
export async function generateQuickEstimateReply(
  inquiryText: string,
  serviceItems: ServiceItemInfo[]
): Promise<QuickEstimateReplyResult> {
  const catalogText = serviceItems
    .map(i => `- ${i.name} | 단가: ${i.unitPrice || "미기재"} | 분류: ${i.category || "-"} | 설명: ${i.description || "-"}`)
    .join("\n");

  const response = await getClient().messages.parse({
    model: "claude-opus-4-8",
    max_tokens: 1024,
    output_config: {
      format: zodOutputFormat(quickEstimateReplySchema),
    },
    messages: [
      {
        role: "user",
        content: `당신은 웹 에이전시 "달빛워크" 담당자가, 정식 상담 전에 고객이 가볍게 "대략 얼마예요?" 하고 물어봤을 때 보낼 답장을 작성하는 보조입니다.
아직 정식 상담이 아니므로 정확한 견적서를 만드는 게 아니라, 서비스 품목표를 참고해서 대략적인 가격대만 안내하는 짧은 답장을 작성하세요.

# 지침
- 서비스 품목표에서 분류가 "패키지"인 항목들의 가격대를 참고해서, 문의 내용에 가장 근접한 패키지(또는 패키지들)를 기준으로 대략적인 가격 범위를 추정하세요.
- 문의 내용이 애매하거나 정보가 부족하면 범위를 넓게 잡고, 정확한 견적은 상담 후 확정된다는 점을 반드시 안내하세요.
- replyText는 문자/카톡으로 바로 보낼 메시지입니다. 정중하지만 편안한 말투로, 5문장 이내로 짧게 작성하세요. 가격대를 안내한 뒤 "정확한 견적은 상담을 통해 확정해드려요" 같은 문장으로 마무리하세요.
- 서명(이름·직함·연락처)은 절대 쓰지 마세요.
- priceRangeLabel은 replyText에 담긴 가격대만 짧게 뽑아주세요 (예: "약 250~350만원").

# 서비스 품목표
${catalogText || "(등록된 품목 없음)"}

# 고객 문의 내용
${inquiryText}`,
      },
    ],
  });

  if (response.stop_reason === "refusal") {
    throw new Error("AI가 이 요청을 처리할 수 없습니다. 문의 내용을 확인해주세요.");
  }
  if (!response.parsed_output) {
    throw new Error("AI 응답을 해석하지 못했습니다. 다시 시도해주세요.");
  }
  return response.parsed_output;
}

export interface PreviousSiteStructure {
  menuStructure: { label: string; subItems: string[] }[];
  questions: string[];
  summary: string;
}

export async function generateSiteStructure(
  consultationText: string,
  previous?: PreviousSiteStructure
): Promise<SiteStructureResult> {
  const previousText = previous
    ? `# 이전에 생성한 구성안 (참고용, 이 위에 새 내용을 얹어서 업데이트하세요)
■ 메뉴 구성
${previous.menuStructure.map(m => `- ${m.label}${m.subItems.length > 0 ? '\n' + m.subItems.map(s => `  · ${s}`).join('\n') : ''}`).join('\n')}

■ 이전에 확인이 필요했던 사항
${previous.questions.length > 0 ? previous.questions.map(q => `- ${q}`).join('\n') : '(없음)'}

`
    : '';

  const response = await getClient().messages.parse({
    model: "claude-opus-4-8",
    max_tokens: 4096,
    output_config: {
      format: zodOutputFormat(siteStructureSchema),
    },
    messages: [
      {
        role: "user",
        content: `당신은 웹 에이전시 "달빛워크"에서 고객과의 상담 내용을 바탕으로 홈페이지 구성안을 잡아주는 기획 보조입니다.
아래 "상담 내용"을 분석해서 대략적인 메뉴 구성과, 구성안을 확정하기 전에 고객에게 반드시 확인해야 할 질문 목록을 뽑아주세요.

# 지침
- 메뉴 구성은 실제 웹사이트에서 흔히 쓰이는 1depth 메뉴 단위(Home, About, Service, Portfolio, Contact 등)로 정리하고, 각 메뉴 아래 들어갈 만한 주요 섹션/하위 페이지를 subItems로 함께 제시하세요.
- 상담 내용에 언급된 업종·목적·요청사항을 최대한 반영해 실제 그 고객사에 맞는 구성으로 만드세요. 일반적인 템플릿을 그대로 베끼지 마세요.
- questions는 상담 내용만으로는 알 수 없어서 구성안을 확정하려면 고객에게 물어봐야 하는 것만 담으세요 (예: 보유 콘텐츠/이미지 여부, 로그인·회원 기능 필요 여부, 다국어 지원 여부, 참고하고 싶은 레퍼런스 사이트, 메인 컬러/톤앤매너 선호 등). 상담 내용에 이미 답이 나와있는 항목은 questions에 넣지 마세요.
- 메뉴/질문 모두 이 프로젝트에 특화되게, 너무 뻔하거나 일반적인 내용은 피하세요.
${previous ? `- 이전에 생성한 구성안이 있습니다. 완전히 새로 만들지 말고 그 위에 얹어서 업데이트하세요: 기존 메뉴는 유지하되 새 상담 내용에 맞게 다듬고, 필요하면 새 메뉴를 추가하세요. 이전 질문 중 새 상담 내용으로 답이 확인된 것은 questions에서 빼고, 여전히 확인이 안 된 것과 새로 생긴 질문만 남기세요.` : ''}

${previousText}# 상담 내용
${consultationText}`,
      },
    ],
  });

  if (response.stop_reason === "refusal") {
    throw new Error("AI가 이 요청을 처리할 수 없습니다. 상담 내용을 확인해주세요.");
  }
  if (!response.parsed_output) {
    throw new Error("AI 응답을 해석하지 못했습니다. 다시 시도해주세요.");
  }
  return response.parsed_output;
}

const clientRequestChecklistSchema = z.object({
  subject: z
    .string()
    .describe("이 안내 메시지를 이메일로 보낼 때 쓸 제목. 간결하고 용건이 바로 보이게 (예: \"[달빛워크] OO 홈페이지 제작 준비자료 요청드립니다\")"),
  items: z
    .array(
      z.object({
        label: z.string().describe("요청할 자료명 (예: 로고 파일, 상품 이미지)"),
        description: z.string().describe("왜 필요한지 · 어떤 형식으로 받으면 좋은지 1문장 설명"),
      })
    )
    .describe("고객에게 요청해야 할 준비자료 목록. 기본 항목을 포함해서 최대 8개 이내."),
  message: z
    .string()
    .describe(
      "고객(대표님)에게 그대로 복사해서 보낼 수 있는 정중한 안내 메시지 본문. 인사말로 시작해 요청 자료를 불릿(•)으로 나열하고, 마지막 줄에 \"질문폼 링크: {{FORM_LINK}}\"를 별도 줄로 한 번 더 넣은 뒤, 짧은 마무리 인사로 끝맺음. 서명·이름·연락처 등 발신자 정보는 절대 넣지 마세요(시스템이 별도로 붙임). 질문폼 링크를 언급하는 모든 자리에는 실제 URL 대신 플레이스홀더 문자열 {{FORM_LINK}}를 정확히 그대로 넣으세요 (수정·변형 금지, 시스템이 나중에 실제 링크로 치환함)."
    ),
});

export type ClientRequestChecklistResult = z.infer<typeof clientRequestChecklistSchema>;

const BASE_CLIENT_REQUEST_ITEMS = `- 로고 파일: 원본 파일(AI, PSD 등) 또는 배경이 투명한 고해상도 PNG
- 홈페이지 기획 질문폼 작성: {{FORM_LINK}} 링크에 접속해서 답변 작성`;

/** 고객사 정보·상담 이력을 바탕으로 홈페이지 제작 전 고객에게 요청해야 할 준비자료 체크리스트 + 발송용 안내 메시지를 AI로 생성
 *  formLink가 있으면 메시지의 {{FORM_LINK}} 플레이스홀더를 실제 링크로 치환해서 반환한다. */
export async function generateClientRequestChecklist(
  input: ClientContextInput,
  formLink?: string
): Promise<ClientRequestChecklistResult> {
  const response = await getClient().messages.parse({
    model: "claude-opus-4-8",
    max_tokens: 2048,
    output_config: {
      format: zodOutputFormat(clientRequestChecklistSchema),
    },
    messages: [
      {
        role: "user",
        content: `당신은 웹 에이전시 "달빛워크" 담당자가 고객(대표님)에게 보낼 "제작 전 준비자료 안내" 메시지를 작성하는 보조입니다.

# 기본 항목 (모든 고객에게 항상 포함)
${BASE_CLIENT_REQUEST_ITEMS}

# 지침
- 위 기본 항목은 items에 그대로 포함하세요.
- 고객사 정보를 참고해서 이 고객사의 홈페이지 유형에 맞게 추가로 필요한 준비자료를 판단해 items에 더하세요.
  예시: 회사소개형이면 "대표 인사말", "회사 연혁", "사업 분야/서비스 소개 자료"를, 병원·전문직이면 "의료진/전문인력 소개 및 보유 장비·자격 사진"을 고려하되, 실제 이 고객사에 맞을 때만 넣으세요. 애매하면 넣지 마세요.
- 쇼핑몰(제품 판매) 사이트인 경우 "상품 이미지 및 상품 설명 자료"는 항상 포함하세요. 단, 이건 실제 상품을 홈페이지에 업로드하기 위해서가 아니라, 어떤 상품을 파는지 보고 홈페이지의 전체적인 분위기·톤앤매너·디자인 방향을 잡기 위한 참고 자료라는 점을 description에 명확히 담으세요 (예: "실제 상품 등록용이 아니라 홈페이지 디자인 톤을 정하기 위한 참고용입니다. 대표 상품 몇 가지의 이미지와 간단한 설명만 보내주세요.").
- items는 기본 항목 포함 최대 8개 이내, 정말 필요한 것만.
- message는 대표님께 보낼 정중한 안내 메시지 본문을 작성하세요. 정중한 인사말로 시작해서 items 전체를 불릿(•)으로 나열하고, 그 아래 "질문폼 링크: {{FORM_LINK}}"를 별도 줄로 한 번 더 적은 다음, 짧은 마무리 인사로 끝내세요. 서명(이름·직함·연락처)은 쓰지 마세요 — 이메일 발송 시 시스템이 별도의 서명을 자동으로 붙입니다.
- 질문폼 항목을 설명할 때는 실제 URL을 만들어내지 말고 반드시 {{FORM_LINK}} 플레이스홀더를 그대로 사용하세요 (예: "홈페이지 기획 질문폼 작성: {{FORM_LINK}} 접속 후 답변 작성").
- subject는 이 메시지를 이메일로 보낼 때 쓸 제목입니다. "[달빛워크]"로 시작하고, 고객사명이 있으면 포함해서 용건이 한눈에 보이게 작성하세요.

# 고객사 정보
고객사명: ${input.clientName || "(미기재)"}
메모: ${input.memo.trim() || "(없음)"}
상담 이력:
${input.consultations.length > 0 ? input.consultations.map((c, i) => `[${i + 1}] ${c}`).join("\n") : "(없음)"}`,
      },
    ],
  });

  const fallback: ClientRequestChecklistResult = {
    subject: `[달빛워크] ${input.clientName ? input.clientName + " " : ""}홈페이지 제작 준비자료 요청드립니다`,
    items: [
      { label: "로고 파일", description: "원본 파일(AI, PSD 등) 또는 배경이 투명한 고해상도 PNG로 준비해 주세요." },
      { label: "홈페이지 기획 질문폼 작성", description: "{{FORM_LINK}} 접속해서 답변을 작성해 주세요." },
    ],
    message: `안녕하세요, ${input.clientName || "고객"}님.\n원활한 홈페이지 제작을 위해 아래 자료를 준비해 주시면 감사하겠습니다.\n\n• 로고 파일: 원본 파일(AI, PSD 등) 또는 배경이 투명한 고해상도 PNG\n• 홈페이지 기획 질문폼 작성: {{FORM_LINK}} 접속해서 답변 작성\n\n질문폼 링크: {{FORM_LINK}}\n\n감사합니다.`,
  };

  const result = response.stop_reason === "refusal" || !response.parsed_output ? fallback : response.parsed_output;

  const linkText = formLink || "(질문폼을 먼저 생성한 뒤 다시 만들어주세요)";
  return {
    ...result,
    items: result.items.map((it) => ({ ...it, description: it.description.replaceAll("{{FORM_LINK}}", linkText) })),
    message: result.message.replaceAll("{{FORM_LINK}}", linkText),
  };
}

const intakeFieldTypeSchema = z.enum(["text", "textarea", "select"]);

const intakeFieldsSchema = z.object({
  fields: z
    .array(
      z.object({
        text: z.string().describe("질문 문구. 입력받은 원본 그대로 유지"),
        type: intakeFieldTypeSchema.describe(
          "text=한 줄 짧은 답변(이메일/전화번호/이름/주소 등), textarea=여러 줄 서술형 답변(장점/소개문구 등 긴 텍스트), select=2~4개의 명확한 선택지 중 고르는 질문"
        ),
        options: z.array(z.string()).describe("type이 select일 때만 실제 선택지 목록(한국어). 그 외엔 빈 배열."),
      })
    )
    .describe("입력받은 질문과 정확히 같은 개수·순서로 반환"),
});

export interface IntakeFieldInput {
  text: string;
  required: boolean;
}

export interface IntakeFieldResult extends IntakeFieldInput {
  type: "text" | "textarea" | "select";
  options?: string[];
}

/** 홈페이지 제작 질문폼의 각 질문에 알맞은 입력 형태(단답/장문/객관식)를 AI로 분류 */
export async function classifyIntakeFormFields(questions: IntakeFieldInput[]): Promise<IntakeFieldResult[]> {
  const fallback = (): IntakeFieldResult[] => questions.map((q) => ({ ...q, type: "textarea" as const }));
  if (questions.length === 0) return [];

  const response = await getClient().messages.parse({
    model: "claude-opus-4-8",
    max_tokens: 4096,
    output_config: {
      format: zodOutputFormat(intakeFieldsSchema),
    },
    messages: [
      {
        role: "user",
        content: `아래는 웹 에이전시가 고객에게 보낼 홈페이지 제작 질문폼의 질문 목록입니다. 각 질문에 알맞은 입력 형태를 정해주세요.

# 지침
- type은 "text"(한 줄 답변 — 이메일/전화번호/이름/주소/사업자등록번호처럼 짧고 정형화된 값), "textarea"(여러 줄 서술형 답변 — 장점/소개문구/요청사항처럼 길게 적어야 하는 내용), "select"(2~4개의 명확한 선택지 중 하나를 고르는 질문 — 준비 여부, 예/아니오 등) 중 하나입니다.
- select로 판단한 경우에만 options에 실제 선택지 목록을 한국어로 자연스럽게 채우세요. 그 외 타입은 options를 빈 배열로 두세요.
- 질문 문구(text)와 개수·순서는 절대 바꾸지 말고 입력받은 그대로 유지하세요.

# 질문 목록
${questions.map((q, i) => `${i + 1}. ${q.text}`).join("\n")}`,
      },
    ],
  });

  if (response.stop_reason === "refusal" || !response.parsed_output) {
    return fallback();
  }

  const { fields } = response.parsed_output;
  if (fields.length !== questions.length) {
    return fallback();
  }

  return fields.map((f, i) => ({
    text: questions[i].text,
    required: questions[i].required,
    type: f.type,
    options: f.type === "select" ? f.options.filter(Boolean) : undefined,
  }));
}

const suggestedQuestionsSchema = z.object({
  questions: z
    .array(
      z.object({
        text: z.string().describe("고객에게 물어볼 질문 문구. 한국어로 자연스럽게 작성."),
        reason: z.string().describe("이 질문이 왜 필요한지 1문장 근거 (담당자가 채택 여부를 판단할 수 있도록)"),
        type: intakeFieldTypeSchema.describe(
          "text=한 줄 짧은 답변, textarea=여러 줄 서술형 답변, select=2~4개의 명확한 선택지 중 고르는 질문"
        ),
        options: z.array(z.string()).describe("type이 select일 때만 실제 선택지 목록(한국어). 그 외엔 빈 배열."),
      })
    )
    .describe("추가로 제안하는 질문 목록. 정말 이 고객사에 특화되어 필요한 것만, 최대 6개 이내로."),
});

export interface SuggestedIntakeQuestion {
  text: string;
  reason: string;
  required: boolean;
  type: "text" | "textarea" | "select";
  options?: string[];
}

export interface ClientContextInput {
  clientName: string;
  memo: string;
  consultations: string[];
  existingQuestions: string[];
}

/** 고객사 정보·상담 이력을 참고해 기본 질문 외에 추가로 물어보면 좋을 질문을 AI로 제안 (담당자가 검토 후 채택/삭제) */
export async function suggestAdditionalIntakeQuestions(
  input: ClientContextInput
): Promise<SuggestedIntakeQuestion[]> {
  if (!input.memo.trim() && input.consultations.length === 0) return [];

  const response = await getClient().messages.parse({
    model: "claude-opus-4-8",
    max_tokens: 2048,
    output_config: {
      format: zodOutputFormat(suggestedQuestionsSchema),
    },
    messages: [
      {
        role: "user",
        content: `당신은 웹 에이전시 "달빛워크"에서 고객에게 보낼 홈페이지 제작 질문폼을 준비하는 기획 보조입니다.
아래 "고객사 정보"를 참고해서, 이미 물어보기로 한 "기본 질문" 외에 이 고객사의 홈페이지 제작을 위해 추가로 물어보면 좋을 질문을 제안하세요.

# 지침
- 이 고객사의 업종·상황에 실제로 특화된 질문만 제안하세요. 어느 고객에게나 물어볼 법한 뻔한 질문은 제안하지 마세요.
- "기본 질문" 목록과 의미가 겹치는 질문은 제안하지 마세요.
- 고객사 정보에서 이미 답을 알 수 있는 내용은 다시 묻지 마세요.
- 정말 필요한 것만 최대 6개 이내로 제안하세요. 애매하면 적게 제안하세요.
- 각 질문마다 왜 필요한지 reason에 짧게 근거를 남기세요 — 담당자가 이를 보고 채택 여부를 결정합니다.

# 기본 질문 (이미 포함됨, 중복 제안 금지)
${input.existingQuestions.map((q, i) => `${i + 1}. ${q}`).join("\n")}

# 고객사 정보
고객사명: ${input.clientName || "(미기재)"}
메모: ${input.memo.trim() || "(없음)"}
상담 이력:
${input.consultations.length > 0 ? input.consultations.map((c, i) => `[${i + 1}] ${c}`).join("\n") : "(없음)"}`,
      },
    ],
  });

  if (response.stop_reason === "refusal" || !response.parsed_output) {
    return [];
  }

  return response.parsed_output.questions.map((q) => ({
    text: q.text,
    reason: q.reason,
    required: false,
    type: q.type,
    options: q.type === "select" ? q.options.filter(Boolean) : undefined,
  }));
}

const emailDraftSchema = z.object({
  subject: z.string().describe("이메일 제목. 용건이 한눈에 보이게 간결히."),
  message: z
    .string()
    .describe(
      "고객(대표님)에게 그대로 보낼 정중한 이메일 본문. 정중한 인사말로 시작해서 용건을 명확히 전달하고, 짧은 마무리 인사로 끝맺음. 서명(이름·직함·연락처)은 쓰지 마세요 — 발송 시 시스템이 자동으로 붙입니다."
    ),
});

export interface EmailDraftContext {
  clientName: string;
  memo: string;
  purpose: string;
}

/** 담당자가 입력한 "메일 보내는 목적"을 바탕으로 이메일 제목+본문 초안을 AI로 생성 (자료 요청 외 임의의 목적) */
export async function generateEmailDraft(
  input: EmailDraftContext
): Promise<{ subject: string; message: string }> {
  const fallback = {
    subject: `[달빛워크] ${input.clientName ? input.clientName + " " : ""}안내드립니다`,
    message: `안녕하세요, ${input.clientName || "고객"}님.\n\n${input.purpose}\n\n감사합니다.`,
  };

  const response = await getClient().messages.parse({
    model: "claude-opus-4-8",
    max_tokens: 1536,
    output_config: {
      format: zodOutputFormat(emailDraftSchema),
    },
    messages: [
      {
        role: "user",
        content: `당신은 웹 에이전시 "달빛워크" 담당자가 고객에게 보낼 이메일 초안을 작성하는 보조입니다.
담당자가 입력한 "메일을 보내는 목적"을 바탕으로, 고객(대표님)에게 그대로 보낼 수 있는 정중한 이메일 제목과 본문을 작성하세요.

# 지침
- 목적에 딱 맞는 용건만 명확하고 간결하게 전달하세요. 불필요하게 길게 쓰지 마세요.
- 정중한 인사말로 시작해서, 용건을 전달하고, 짧은 마무리 인사로 끝내세요.
- 서명(이름·직함·연락처)은 절대 쓰지 마세요 — 발송 시 시스템이 자동으로 붙입니다.
- subject는 "[달빛워크]"로 시작하고 용건이 한눈에 보이게 작성하세요.

# 고객사 정보
고객사명: ${input.clientName || "(미기재)"}
메모: ${input.memo.trim() || "(없음)"}

# 메일을 보내는 목적
${input.purpose}`,
      },
    ],
  });

  if (response.stop_reason === "refusal" || !response.parsed_output) {
    return fallback;
  }
  return response.parsed_output;
}

const smsDraftSchema = z.object({
  message: z
    .string()
    .describe(
      "고객에게 그대로 보낼 문자 메시지. 존댓말이지만 친근하고 편안한 말투로, 이메일보다 훨씬 짧고 간결하게. 딱딱한 격식체·서명 없이 용건만 자연스럽게 전달."
    ),
});

export interface SmsDraftContext {
  clientName: string;
  memo: string;
  purpose: string;
}

/** 담당자가 입력한 "문자 보내는 목적"을 바탕으로, 이메일보다 짧고 친근한 말투의 문자 초안을 AI로 생성 */
export async function generateSmsDraft(input: SmsDraftContext): Promise<{ message: string }> {
  const fallback = {
    message: `안녕하세요 대표님! ${input.purpose}`,
  };

  const response = await getClient().messages.parse({
    model: "claude-opus-4-8",
    max_tokens: 512,
    output_config: {
      format: zodOutputFormat(smsDraftSchema),
    },
    messages: [
      {
        role: "user",
        content: `당신은 웹 에이전시 "달빛워크" 담당자가 고객에게 보낼 문자(SMS/카카오톡) 메시지를 작성하는 보조입니다.
담당자가 입력한 "문자를 보내는 목적"을 바탕으로, 고객에게 그대로 보낼 수 있는 메시지를 작성하세요.

# 지침
- 이메일과 달리 문자는 짧고 편하게 읽히는 게 중요해요. 3~5문장 이내로 간결하게 작성하세요.
- 존댓말은 유지하되, 딱딱한 격식체(공문서 같은 말투) 대신 친근하고 편안한 말투로 쓰세요. 이모지는 과하지 않게 최대 1개 정도만 필요하면 사용하세요.
- 인사말은 고객사명을 붙이지 말고 "안녕하세요 대표님!" 정도로 가볍게, 용건을 자연스럽게 전달하고, 짧게 마무리하세요.
- 서명(이름·직함·연락처)은 쓰지 마세요.

# 고객사 정보
고객사명: ${input.clientName || "(미기재)"}
메모: ${input.memo.trim() || "(없음)"}

# 문자를 보내는 목적
${input.purpose}`,
      },
    ],
  });

  if (response.stop_reason === "refusal" || !response.parsed_output) {
    return fallback;
  }
  return response.parsed_output;
}

const modificationEstimateSchema = z.object({
  recommendedTotal: z.number().int().describe("권장 총견적 금액(원). 숫자만."),
  lineItems: z
    .array(
      z.object({
        task: z.string().describe("작업 내용"),
        amount: z.number().int().nullable().describe("이 작업의 금액(원). 다른 작업에 묶여 별도 금액 없이 포함된 경우 null"),
        reason: z.string().describe("이 금액(또는 '포함' 처리) 산정 이유. 간결하게 한 문장 이내."),
      })
    )
    .describe("작업별 산정표"),
  explanation: z.string().describe("해당 총견적으로 판단한 핵심 이유 1~2문장"),
  assumptions: z.array(z.string()).describe("요청 내용이 모호해서 가정하고 산정한 내용 목록. 모호한 부분이 없으면 빈 배열."),
});

export type ModificationEstimateResult = z.infer<typeof modificationEstimateSchema>;

const MODIFICATION_PRICING_POLICY = `[기본 수정 단가]

1. 텍스트·금액·연락처 수정
- 1~3곳: 10,000원
- 4~7곳: 20,000원
- 8~15곳: 30,000원
- 그 이상: 작업량과 난이도에 따라 30,000원 이상으로 산정
- 기존 디자인 안에서 문구를 삭제하거나 추가하는 작업도 이 기준에 포함

2. 기존 이미지 단순 교체
- 1~3장: 10,000원부터
- 이미지 제작이나 별도 편집이 필요하면 추가 작업으로 판단

3. 버튼·링크 수정 및 연결
- 단독 요청: 10,000원부터
- 다른 수정 작업과 함께 요청된 간단한 링크 연결은 전체 견적에 포함할 수 있음

4. 디자인·레이아웃 작업
- 새로운 안내 박스, 강조 영역, 섹션 구성 등은 작업량에 따라 별도 산정
- 아래 기존 견적 사례를 참고해 금액 수준을 맞출 것

[기존 견적 사례]

사례 1.
- 여러 곳의 금액 변경
- 기존 문구 삭제 및 신규 문구 추가
- 여러 섹션에 걸쳐 10곳 이상 수정
→ 전체 견적: 30,000원

사례 2.
- 책임보장 문구 추가 및 강조 디자인 적용
- '1350' 하단에 1차·2차 출국 안내 문구 및 박스 추가
- 네이버 링크 연결
→ 세 가지 작업을 모두 포함한 전체 견적: 50,000원

[금액 산정 원칙]

- 요청 문장의 개수보다 실제 수정 위치, 작업량, 디자인 변경 정도를 기준으로 판단한다.
- 기존 디자인을 활용할 수 있다면 그에 맞게 비용을 낮춰 산정한다.
- 하나의 박스를 만들면서 들어가는 문구와 디자인은 하나의 작업으로 묶어 중복 계산하지 않는다.
- 소규모 작업 여러 개를 함께 진행할 때는 항목별 최소 비용을 무조건 합산하지 말고 전체 작업량으로 판단한다.
- 기존 사례와 비슷한 작업은 비슷한 금액으로 제안한다.
- 고객이 요청하지 않은 작업이나 비용은 추가하지 않는다.
- 요청이 조금 모호하면 가정을 짧게 밝히고 가견적을 제시한다.
- 새 페이지 제작이나 복잡한 기능 개발처럼 기존 기준으로 판단하기 어려운 작업은 assumptions에 "확인이 필요합니다"라고 남기고, 그 부분을 제외한 나머지만 산정한다.
- 부가세나 결제 조건은 반영하지 않는다.`;

/** 고객의 홈페이지 수정 요청사항을 내부 단가 정책에 따라 분석해 수정견적 금액을 산정 */
export async function generateModificationEstimate(requestText: string): Promise<ModificationEstimateResult> {
  const response = await getClient().messages.parse({
    model: "claude-opus-4-8",
    max_tokens: 2048,
    output_config: {
      format: zodOutputFormat(modificationEstimateSchema),
    },
    messages: [
      {
        role: "user",
        content: `당신은 웹 에이전시 "달빛워크"에서 기존 홈페이지의 "수정 요청"에 대한 견적을 산정하는 담당자입니다.
아래 "단가 정책"을 반드시 준수해서 "고객 수정 요청사항"에 대한 견적을 산정하세요.

${MODIFICATION_PRICING_POLICY}

# 답변 지침
- lineItems는 실제 작업 단위로 묶어서 구성하세요. 하나의 묶음으로 처리한 작업은 amount를 null로 하고 reason에 "~에 포함"처럼 남기세요.
- recommendedTotal은 lineItems의 amount(null 제외) 합계와 반드시 일치해야 합니다.
- explanation에는 이 금액으로 판단한 핵심 이유를 1~2문장으로 작성하세요.
- 요청이 모호한 부분이 있으면 assumptions에 짧게 가정을 남기세요.

# 고객 수정 요청사항
${requestText}`,
      },
    ],
  });

  if (response.stop_reason === "refusal") {
    throw new Error("AI가 이 요청을 처리할 수 없습니다. 요청 내용을 확인해주세요.");
  }
  if (!response.parsed_output) {
    throw new Error("AI 응답을 해석하지 못했습니다. 다시 시도해주세요.");
  }
  return response.parsed_output;
}

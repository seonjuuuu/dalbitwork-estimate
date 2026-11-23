import { useEffect, useState } from 'react';
import { useLocation } from 'wouter';
import { trpc } from '@/lib/trpc';
import { FileText, FileCheck, Building2, TrendingUp, AlertCircle, Loader2, Edit, MessageSquare, Wallet, Sparkles, BarChart3, Search, ExternalLink, Globe } from 'lucide-react';
import KanbanBoard from '@/components/KanbanBoard';
import TodoList from '@/components/TodoList';
import PushNotificationCard from '@/components/PushNotificationCard';
import TodayBriefCard from '@/components/TodayBriefCard';
import ReceivedMailCard from '@/components/ReceivedMailCard';
import HomepageConsultationCard from '@/components/HomepageConsultationCard';
import QuickEstimateReplyDialog from '@/components/QuickEstimateReplyDialog';
import AIModificationEstimateDialog from '@/components/AIModificationEstimateDialog';
import { Button } from '@/components/ui/button';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, Legend,
} from 'recharts';

const COLORS = ['#94a3b8', '#60a5fa', '#F7AE00'];

function formatAmount(n: number) {
  if (n >= 100_000_000) return `${(n / 100_000_000).toFixed(1)}억`;
  if (n >= 10_000) return `${Math.round(n / 10_000).toLocaleString('ko-KR')}만`;
  return n.toLocaleString('ko-KR');
}

function SummaryCard({
  icon: Icon,
  label,
  value,
  sub,
  color,
  onClick,
  active,
}: {
  icon: React.ElementType;
  label: string;
  value: string;
  sub?: string;
  color: string;
  onClick?: () => void;
  active?: boolean;
}) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      onClick={onClick}
      className={`w-full text-left bg-card border rounded-xl p-5 flex items-start gap-4 transition-colors ${
        active ? 'border-primary' : 'border-border'
      } ${onClick ? 'hover:bg-accent/40 cursor-pointer' : ''}`}
    >
      <div className={`w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0 ${color}`}>
        <Icon className="w-5 h-5" />
      </div>
      <div>
        <p className="text-xs text-muted-foreground mb-1">{label}</p>
        <p className="text-xl font-bold text-foreground">{value}</p>
        {sub && <p className="text-xs text-muted-foreground mt-0.5">{sub}</p>}
      </div>
    </Tag>
  );
}

function MonthlyPerformanceBanner({
  contractCount,
  contractAmount,
  consultationCount,
  paymentAmount,
}: {
  contractCount: number;
  contractAmount: number;
  consultationCount: number;
  paymentAmount: number;
}) {
  const stats = [
    {
      icon: TrendingUp,
      label: '이번 달 실적',
      value: `${formatAmount(contractAmount)}원`,
      sub: `${contractCount}건`,
    },
    {
      icon: MessageSquare,
      label: '상담 건수',
      value: `${consultationCount}건`,
    },
    {
      icon: Wallet,
      label: '입금액',
      value: `${formatAmount(paymentAmount)}원`,
    },
  ];

  return (
    <div className="bg-primary/5 border border-primary/20 rounded-xl px-5 py-4 flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-8">
      {stats.map((s) => (
        <div key={s.label} className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 bg-primary/10 text-primary">
            <s.icon className="w-4 h-4" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground">{s.label}</p>
            <p className="text-base font-bold text-foreground">
              {s.value}
              {s.sub && <span className="text-xs font-normal text-muted-foreground ml-1">{s.sub}</span>}
            </p>
          </div>
        </div>
      ))}
    </div>
  );
}

export default function Dashboard() {
  const [, navigate] = useLocation();
  const { data, isLoading, refetch } = trpc.dashboard.getData.useQuery();
  const [expandedStatus, setExpandedStatus] = useState<string | null>('계약');
  const { data: allClients = [], isLoading: isLoadingAllClients } = trpc.clients.list.useQuery(undefined, { enabled: !!expandedStatus });
  const [expandedCard, setExpandedCard] = useState<'contract' | 'consulting' | 'unpaid' | null>(null);
  const [quickReplyOpen, setQuickReplyOpen] = useState(false);
  const [modificationEstimateOpen, setModificationEstimateOpen] = useState(false);

  // 자정이 지나면 "이번 달" 데이터를 자동으로 새로고침 (탭을 켜둔 채로 날짜가 바뀌어도 반영)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const scheduleNextRefetch = () => {
      const now = new Date();
      const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 5);
      timer = setTimeout(() => {
        refetch();
        scheduleNextRefetch();
      }, nextMidnight.getTime() - now.getTime());
    };
    scheduleNextRefetch();
    return () => clearTimeout(timer);
  }, [refetch]);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-full">
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!data) return null;

  const {
    thisMonthContractCount,
    thisMonthContractAmount,
    unpaidAmount,
    consultingCount,
    monthlyNewContractCount,
    monthlyNewContractAmount,
    monthlyConsultationCount,
    monthlyPaymentAmount,
    recentDocs,
    monthlySummary,
    clientStatus,
    contractClientsList,
    consultingClientsList,
    unpaidBreakdown,
  } = data;

  const toggleCard = (card: 'contract' | 'consulting' | 'unpaid') => {
    setExpandedCard((prev) => (prev === card ? null : card));
  };

  const now = new Date();
  const monthLabel = `${now.getMonth() + 1}월`;

  return (
    <div className="max-w-6xl mx-auto p-6 space-y-8">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-foreground">대시보드</h1>
          <p className="text-sm text-muted-foreground mt-1">{now.getFullYear()}년 {monthLabel} 현황</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setModificationEstimateOpen(true)} className="gap-1.5">
            <Sparkles className="w-3.5 h-3.5" />
            AI 수정견적
          </Button>
          <Button variant="outline" size="sm" onClick={() => setQuickReplyOpen(true)} className="gap-1.5">
            <Sparkles className="w-3.5 h-3.5" />
            빠른 견적 문의 답장
          </Button>
        </div>
      </div>

      {/* 홈페이지 및 트래킹 바로가기 */}
      <div className="flex flex-wrap gap-2">
        <Button asChild variant="default" size="sm" className="gap-1.5">
          <a href="https://www.dalbit-work.co.kr/" target="_blank" rel="noreferrer">
            <Globe className="w-3.5 h-3.5" />
            달빛워크 홈페이지
            <ExternalLink className="w-3 h-3" />
          </a>
        </Button>
        <Button asChild variant="outline" size="sm" className="gap-1.5">
          <a href="https://analytics.google.com/" target="_blank" rel="noreferrer">
            <BarChart3 className="w-3.5 h-3.5" />
            GA4
            <ExternalLink className="w-3 h-3 text-muted-foreground" />
          </a>
        </Button>
        <Button asChild variant="outline" size="sm" className="gap-1.5">
          <a href="https://analytics.naver.com/" target="_blank" rel="noreferrer">
            <BarChart3 className="w-3.5 h-3.5" />
            네이버 애널리틱스
            <ExternalLink className="w-3 h-3 text-muted-foreground" />
          </a>
        </Button>
        <Button asChild variant="outline" size="sm" className="gap-1.5">
          <a href="https://search.google.com/search-console" target="_blank" rel="noreferrer">
            <Search className="w-3.5 h-3.5" />
            구글 서치 콘솔
            <ExternalLink className="w-3 h-3 text-muted-foreground" />
          </a>
        </Button>
        <Button asChild variant="outline" size="sm" className="gap-1.5">
          <a href="https://searchadvisor.naver.com/" target="_blank" rel="noreferrer">
            <Search className="w-3.5 h-3.5" />
            네이버 서치어드바이저
            <ExternalLink className="w-3 h-3 text-muted-foreground" />
          </a>
        </Button>
      </div>

      <QuickEstimateReplyDialog isOpen={quickReplyOpen} onClose={() => setQuickReplyOpen(false)} />
      <AIModificationEstimateDialog isOpen={modificationEstimateOpen} onClose={() => setModificationEstimateOpen(false)} />

      {/* 오늘의 할 일 및 일정 */}
      <TodayBriefCard />

      {/* 홈페이지 상담폼 안읽음 */}
      <HomepageConsultationCard />

      {/* 고객사에서 받은 메일 */}
      <ReceivedMailCard />

      {/* 이번 달 실적 알림 */}
      <MonthlyPerformanceBanner
        contractCount={monthlyNewContractCount}
        contractAmount={monthlyNewContractAmount}
        consultationCount={monthlyConsultationCount}
        paymentAmount={monthlyPaymentAmount}
      />

      {/* 요약 카드 */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <SummaryCard
          icon={FileCheck}
          label="진행중 계약 건수"
          value={`${thisMonthContractCount}건`}
          color="bg-amber-100 text-amber-600 dark:bg-amber-900/30 dark:text-amber-400"
          onClick={thisMonthContractCount > 0 ? () => toggleCard('contract') : undefined}
          active={expandedCard === 'contract'}
        />
        <SummaryCard
          icon={TrendingUp}
          label="진행중 계약 금액"
          value={`${formatAmount(thisMonthContractAmount)}원`}
          sub={thisMonthContractAmount > 0 ? `${thisMonthContractAmount.toLocaleString('ko-KR')}원` : undefined}
          color="bg-blue-100 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400"
          onClick={thisMonthContractCount > 0 ? () => toggleCard('contract') : undefined}
          active={expandedCard === 'contract'}
        />
        <SummaryCard
          icon={Building2}
          label="상담 중 고객"
          value={`${consultingCount}명`}
          sub="계약 전 고객"
          color="bg-violet-100 text-violet-600 dark:bg-violet-900/30 dark:text-violet-400"
          onClick={consultingCount > 0 ? () => toggleCard('consulting') : undefined}
          active={expandedCard === 'consulting'}
        />
        <SummaryCard
          icon={AlertCircle}
          label="미수금"
          value={unpaidAmount > 0 ? `${formatAmount(unpaidAmount)}원` : '없음'}
          sub={unpaidAmount > 0 ? `${unpaidAmount.toLocaleString('ko-KR')}원` : undefined}
          color={unpaidAmount > 0
            ? 'bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400'
            : 'bg-emerald-100 text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-400'}
          onClick={unpaidAmount > 0 ? () => toggleCard('unpaid') : undefined}
          active={expandedCard === 'unpaid'}
        />
      </div>

      {/* 요약 카드 상세 내역 */}
      {expandedCard && (
        <div className="bg-card border border-border rounded-xl p-5 -mt-4">
          {expandedCard === 'contract' && (
            <>
              <h3 className="text-sm font-semibold text-foreground mb-3">진행중 계약 고객사 ({contractClientsList.length}곳)</h3>
              <div className="space-y-1">
                {contractClientsList.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => navigate(`/clients/${c.id}`)}
                    className="w-full flex items-center justify-between text-sm text-foreground hover:text-primary hover:bg-accent rounded px-2 py-1.5 transition-colors"
                  >
                    <span className="truncate">{c.name}</span>
                    <span className="text-muted-foreground flex-shrink-0 ml-3">{c.contractAmount.toLocaleString('ko-KR')}원</span>
                  </button>
                ))}
              </div>
            </>
          )}
          {expandedCard === 'consulting' && (
            <>
              <h3 className="text-sm font-semibold text-foreground mb-3">상담 중 고객사 ({consultingClientsList.length}곳)</h3>
              <div className="space-y-1">
                {consultingClientsList.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => navigate(`/clients/${c.id}`)}
                    className="w-full flex items-center justify-between text-sm text-foreground hover:text-primary hover:bg-accent rounded px-2 py-1.5 transition-colors"
                  >
                    <span className="truncate">{c.name}</span>
                    <span className="text-muted-foreground flex-shrink-0 ml-3">{c.status}</span>
                  </button>
                ))}
              </div>
            </>
          )}
          {expandedCard === 'unpaid' && (
            <>
              <h3 className="text-sm font-semibold text-foreground mb-3">미수금 내역 ({unpaidBreakdown.length}건)</h3>
              <div className="space-y-1">
                {unpaidBreakdown.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => navigate(`/clients/${c.id}`)}
                    className="w-full flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-0 text-sm text-foreground hover:text-primary hover:bg-accent rounded px-2 py-1.5 transition-colors"
                  >
                    <span className="truncate text-left">{c.name}</span>
                    <span className="flex items-center gap-2 flex-wrap sm:flex-nowrap sm:flex-shrink-0 sm:ml-3 text-xs">
                      <span className="text-muted-foreground">{c.paidAmount.toLocaleString('ko-KR')} / {c.contractAmount.toLocaleString('ko-KR')}원</span>
                      <span className="font-semibold text-red-600">−{c.unpaidAmount.toLocaleString('ko-KR')}원</span>
                    </span>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* 할 일 */}
      <TodoList />

      {/* 푸시 알림 설정 */}
      <PushNotificationCard />

      {/* 중간: 최근 활동 + 도넛 차트 */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* 최근 활동 */}
        <div className="lg:col-span-2 bg-card border border-border rounded-xl p-5">
          <h2 className="text-sm font-semibold text-foreground mb-4">최근 활동</h2>
          {recentDocs.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-8">저장된 문서가 없습니다.</p>
          ) : (
            <div className="space-y-1">
              {recentDocs.map((doc) => (
                <button
                  key={doc.id}
                  onClick={() => navigate(doc.type === 'proposal' ? `/proposals/${doc.id}` : `/estimates/${doc.id}`)}
                  className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-accent transition-colors text-left group"
                >
                  <div className={`w-6 h-6 rounded flex items-center justify-center flex-shrink-0 ${
                    doc.type === 'proposal'
                      ? 'bg-blue-100 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400'
                      : 'bg-amber-100 text-amber-600 dark:bg-amber-900/30 dark:text-amber-400'
                  }`}>
                    {doc.type === 'proposal'
                      ? <FileText className="w-3.5 h-3.5" />
                      : <FileCheck className="w-3.5 h-3.5" />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-foreground truncate">
                      {doc.title || '(제목 없음)'}
                    </p>
                    <p className="text-xs text-muted-foreground truncate">
                      {doc.clientName || '(고객사 없음)'} · {doc.date}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    {doc.totalMin > 0 && (
                      <span className="text-xs font-semibold text-foreground">
                        {formatAmount(doc.totalMin)}원
                      </span>
                    )}
                    <Edit className="w-3.5 h-3.5 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity" />
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* 상담 vs 계약 도넛 */}
        <div className="bg-card border border-border rounded-xl p-5">
          <h2 className="text-sm font-semibold text-foreground mb-4">고객 현황</h2>
          {clientStatus[0].value === 0 && clientStatus[1].value === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-8">등록된 고객이 없습니다.</p>
          ) : (
            <>
              <ResponsiveContainer width="100%" height={180}>
                <PieChart>
                  <Pie
                    data={clientStatus}
                    cx="50%"
                    cy="50%"
                    innerRadius={50}
                    outerRadius={75}
                    paddingAngle={3}
                    dataKey="value"
                  >
                    {clientStatus.map((_, i) => (
                      <Cell key={i} fill={COLORS[i % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(v) => `${v}명`} />
                  <Legend iconType="circle" iconSize={8} />
                </PieChart>
              </ResponsiveContainer>
              <div className="flex justify-center gap-6 mt-2">
                {clientStatus.map((s, i) => (
                  <button
                    key={s.name}
                    onClick={() => setExpandedStatus((prev) => (prev === s.name ? null : s.name))}
                    disabled={s.value === 0}
                    className={`text-center rounded-md px-2 py-1 transition-colors ${
                      s.value === 0 ? 'cursor-default' : 'hover:bg-accent cursor-pointer'
                    } ${expandedStatus === s.name ? 'bg-accent' : ''}`}
                  >
                    <p className="text-lg font-bold" style={{ color: COLORS[i] }}>{s.value}</p>
                    <p className="text-xs text-muted-foreground">{s.name}</p>
                  </button>
                ))}
              </div>

              {expandedStatus && (
                <div className="mt-3 pt-3 border-t border-border">
                  {isLoadingAllClients ? (
                    <div className="flex items-center justify-center py-4">
                      <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
                    </div>
                  ) : (
                    <>
                      <p className="text-[11px] font-semibold text-muted-foreground mb-1.5">
                        {expandedStatus} 고객사 ({allClients.filter((c) => (c.status ?? '상담') === expandedStatus).length}곳)
                      </p>
                      <div className="max-h-40 overflow-y-auto space-y-0.5">
                        {allClients
                          .filter((c) => (c.status ?? '상담') === expandedStatus)
                          .map((c) => (
                            <button
                              key={c.id}
                              onClick={() => navigate(`/clients/${c.id}`)}
                              className="w-full text-left text-sm text-foreground hover:text-primary hover:bg-accent rounded px-2 py-1 transition-colors truncate"
                            >
                              {c.name}
                            </button>
                          ))}
                      </div>
                    </>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* 칸반 보드 */}
      <div className="bg-card border border-border rounded-xl p-5">
        <h2 className="text-sm font-semibold text-foreground mb-4">프로젝트 진행 현황</h2>
        <KanbanBoard hide={['완료']} />
      </div>

      {/* 월별 매출 막대 차트 */}
      <div className="bg-card border border-border rounded-xl p-5">
        <h2 className="text-sm font-semibold text-foreground mb-6">최근 6개월 계약 금액</h2>
        {monthlySummary.every(m => m.amount === 0) ? (
          <p className="text-sm text-muted-foreground text-center py-8">계약 데이터가 없습니다.</p>
        ) : (
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={monthlySummary} margin={{ top: 4, right: 16, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
              <XAxis dataKey="label" tick={{ fontSize: 12 }} axisLine={false} tickLine={false} />
              <YAxis
                tickFormatter={(v) => v === 0 ? '0' : formatAmount(v)}
                tick={{ fontSize: 11 }}
                axisLine={false}
                tickLine={false}
                width={50}
              />
              <Tooltip
                formatter={(v: number) => [`${v.toLocaleString('ko-KR')}원`, '계약금액']}
                cursor={{ fill: 'var(--accent)' }}
              />
              <Bar dataKey="amount" fill="#F7AE00" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}

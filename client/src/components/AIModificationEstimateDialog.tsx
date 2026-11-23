import { useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Sparkles, Loader2, Copy } from 'lucide-react';
import { toast } from 'sonner';
import { trpc } from '@/lib/trpc';

interface AIModificationEstimateDialogProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function AIModificationEstimateDialog({ isOpen, onClose }: AIModificationEstimateDialogProps) {
  const [requestText, setRequestText] = useState('');

  const estimateMutation = trpc.ai.draftModificationEstimate.useMutation();
  const result = estimateMutation.data;

  const handleClose = () => {
    setRequestText('');
    estimateMutation.reset();
    onClose();
  };

  const handleGenerate = async () => {
    if (!requestText.trim()) {
      toast.error('고객 수정 요청사항을 입력해주세요.');
      return;
    }
    try {
      await estimateMutation.mutateAsync({ requestText });
    } catch {
      toast.error('수정견적 산정에 실패했습니다.');
    }
  };

  const handleCopy = async () => {
    if (!result) return;
    const lines = [
      `권장 총견적: ${result.recommendedTotal.toLocaleString('ko-KR')}원`,
      '',
      ...result.lineItems.map(
        (li) => `- ${li.task}: ${li.amount === null ? '포함' : `${li.amount.toLocaleString('ko-KR')}원`} (${li.reason})`
      ),
      '',
      result.explanation,
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      toast.success('클립보드에 복사했습니다.');
    } catch {
      toast.error('복사에 실패했습니다.');
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && handleClose()}>
      <DialogContent className="sm:max-w-[560px] max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-primary" />
            AI 수정견적
          </DialogTitle>
          <DialogDescription>
            고객의 홈페이지 수정 요청사항을 붙여넣으면 내부 단가 정책에 따라 수정견적을 산정해드려요.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="space-y-2">
            <Label>고객 수정 요청사항 *</Label>
            <Textarea
              value={requestText}
              onChange={(e) => setRequestText(e.target.value)}
              rows={8}
              placeholder="예: 메인 배너 문구 2곳 수정, 전화번호 1곳 변경, 하단에 안내 박스 추가 부탁드려요."
              className="resize-y min-h-[160px]"
            />
          </div>

          {result && (
            <div className="space-y-3 rounded-lg border border-border bg-muted/30 p-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-primary">
                  권장 총견적: {result.recommendedTotal.toLocaleString('ko-KR')}원
                </span>
                <Button size="sm" variant="ghost" onClick={handleCopy} className="h-7 text-xs gap-1">
                  <Copy className="w-3 h-3" />복사하기
                </Button>
              </div>

              <div className="space-y-1.5">
                {result.lineItems.map((li, i) => (
                  <div key={i} className="flex items-start justify-between gap-3 text-sm border-b border-border/60 last:border-0 pb-1.5 last:pb-0">
                    <div className="flex-1 min-w-0">
                      <p className="text-foreground">{li.task}</p>
                      <p className="text-xs text-muted-foreground">{li.reason}</p>
                    </div>
                    <span className="text-sm font-medium text-foreground whitespace-nowrap">
                      {li.amount === null ? '포함' : `${li.amount.toLocaleString('ko-KR')}원`}
                    </span>
                  </div>
                ))}
              </div>

              <p className="text-sm text-foreground whitespace-pre-wrap">{result.explanation}</p>

              {result.assumptions.length > 0 && (
                <div className="space-y-1 pt-1 border-t border-border/60">
                  <p className="text-xs font-medium text-muted-foreground">가정 및 확인 필요 사항</p>
                  {result.assumptions.map((a, i) => (
                    <p key={i} className="text-xs text-muted-foreground">· {a}</p>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={handleClose} disabled={estimateMutation.isPending}>닫기</Button>
          <Button onClick={handleGenerate} disabled={estimateMutation.isPending} className="gap-2">
            {estimateMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            AI 수정견적 산정
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

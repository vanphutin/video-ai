import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { SummaryTab } from './learning/SummaryTab'
import { QuizTab } from './learning/QuizTab'
import { PracticeTab } from './learning/PracticeTab'
import { LabTab } from './learning/LabTab'
import { useLearnStore } from '../stores/learnStore'

export type LearningTab = 'summary' | 'quiz' | 'practice' | 'lab'

const TABS: { id: LearningTab; label: string }[] = [
  { id: 'summary', label: 'Summary' },
  { id: 'quiz', label: 'Quiz' },
  { id: 'practice', label: 'Practice' },
  { id: 'lab', label: 'Lab' },
]

interface LearningHubProps {
  jobId: string
  initialTab?: LearningTab
}

export function LearningHub({ jobId, initialTab = 'summary' }: LearningHubProps) {
  const [active, setActive] = useState<LearningTab>(initialTab)
  const { content, loading, loadContent } = useLearnStore()

  useEffect(() => {
    if (!content[jobId] && !loading[jobId]) {
      loadContent(jobId).catch(() => toast.error('Could not load learning content'))
    }
  }, [jobId, content, loading, loadContent])

  return (
    <div className="space-y-4">
      <div role="tablist" className="flex gap-1 rounded-xl p-1" style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border)' }}>
        {TABS.map((tab) => (
          <button
            key={tab.id}
            role="tab"
            aria-selected={active === tab.id}
            aria-controls={`panel-${tab.id}`}
            id={`tab-${tab.id}`}
            type="button"
            onClick={() => setActive(tab.id)}
            className="flex-1 rounded-lg py-2 text-sm font-medium"
            style={{
              background: active === tab.id ? 'var(--bg-surface)' : 'transparent',
              color: active === tab.id ? 'var(--text-primary)' : 'var(--text-muted)',
              boxShadow: active === tab.id ? '0 1px 4px rgba(0,0,0,0.3)' : 'none',
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div role="tabpanel" id={`panel-${active}`} aria-labelledby={`tab-${active}`}>
        {active === 'summary' && <SummaryTab jobId={jobId} />}
        {active === 'quiz' && <QuizTab jobId={jobId} />}
        {active === 'practice' && <PracticeTab jobId={jobId} />}
        {active === 'lab' && <LabTab jobId={jobId} />}
      </div>
    </div>
  )
}

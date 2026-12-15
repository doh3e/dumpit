import { useState } from 'react'
import { Link } from 'react-router-dom'
import PixelIcon from '../components/common/PixelIcon'
import PixelMark from '../components/common/PixelMark'

const AI_TOTAL = { label: '일일 총 한도', points: '100', unit: '점' }

const AI_COSTS = [
  { label: '태스크 추가 및 AI 분석', points: '1', unit: '점' },
  { label: '우선순위 재분석', points: '1', unit: '점' },
  { label: '서브태스크 제안', points: '3', unit: '점' },
  { label: '브레인덤프 분석', points: '5', unit: '점' },
  { label: '아이디어 분석', points: '5', unit: '점' },
  { label: '아이디어를 태스크로 변환', points: '1', unit: '점' },
  { label: '그 외 모든 활동', points: null, unit: '무료' },
]

const HELP_ARTICLES = [
  {
    id: 'ai',
    icon: 'energy',
    title: '베타 서비스와 AI 사용량',
    summary: '모든 활동이 무료인 대신 AI 기능에는 하루 사용량 제한이 있어요.',
    body: 'Dumpit!은 현재 베타 서비스 중이에요. 모든 활동이 무료인 대신, AI를 활용하는 기능에는 일일 사용량 제한이 있어요.',
  },
  {
    id: 'dashboard',
    icon: 'home',
    title: '대시보드',
    summary: '할 일을 등록하면 우선순위와 마감 시각에 맞춰 정리돼요.',
    body: '할 일을 등록하면 AI가 우선순위를 분석해 줘요. 등록한 할 일은 마감 시각과 우선순위에 따라 지금 할 일과 오늘의 궤도에 정리돼요.',
  },
  {
    id: 'brain-dump',
    icon: 'dump',
    title: '브레인덤프',
    summary: '줄글로 적으면 AI가 할 일과 아이디어로 나눠 정리해 줘요.',
    body: '생각나는 대로 줄글로 적으면 AI가 할 일과 아이디어로 나눠 정리해 줘요. 필요한 항목만 골라 담을 수 있어요.',
  },
  {
    id: 'ideas',
    icon: 'idea',
    title: '아이디어',
    summary: '떠오른 생각을 계층 구조로 정리하고 태스크로 전환할 수 있어요.',
    body: '떠오른 생각을 계층 구조의 아이디어로 정리할 수 있어요. 새 하위 아이디어는 상위의 카테고리를 따라가요. 태스크로 전환한 뒤에도 할 일 상세에서 상위 아이디어 제목을 볼 수 있어요.',
  },
  {
    id: 'routines',
    icon: 'routine',
    title: '루틴',
    summary: '반복 일정을 설정하면 정해진 주기마다 할 일이 자동 생성돼요.',
    body: '반복 일정을 설정하면 정해진 주기마다 자동으로 할 일이 생성돼요. 활동 시간도 루틴 화면에서 바꿀 수 있어요.',
  },
  {
    id: 'pomodoro',
    icon: 'tomato',
    title: '뽀모도로',
    summary: '정해 둔 시간만큼 집중하고 휴식하며 코인을 쌓을 수 있어요.',
    body: '정해 둔 시간만큼 집중하고 휴식해요. 집중 세트를 마치면 코인을 받을 수 있어요.',
  },
  {
    id: 'achievements',
    icon: 'sparkle',
    title: '마이페이지와 업적',
    summary: 'AI 메모리와 통계를 확인하고 업적으로 받은 꾸미기를 찾아보세요.',
    body: '마이페이지 위쪽에서 AI 메모리를 수정하고 통계를 열 수 있어요. 업적을 누르면 진행도와 받은 보상이 보여요. 상점의 행성·스티커 목록 아래에서 업적으로 얻은 꾸미기를 확인하세요. 행성은 장착하거나 기본으로 되돌릴 수 있고, 스티커는 할 일과 아이디어에 붙일 수 있어요.',
  },
]

function CostValue({ points, unit }) {
  if (points == null) {
    return <span className="text-sm font-bold text-dark">{unit}</span>
  }
  return (
    <span className="text-sm font-bold text-dark">
      <span className="font-dungeon font-normal">{points}</span>
      {unit}
    </span>
  )
}

export default function HelpPage() {
  const [selectedId, setSelectedId] = useState(HELP_ARTICLES[0].id)
  const selected = HELP_ARTICLES.find((item) => item.id === selectedId) || HELP_ARTICLES[0]

  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="sr-only">도움말</h1>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,360px)_minmax(0,1fr)] lg:items-start">
        <section aria-label="도움말 목록" className="min-w-0">
          <div className="mb-3 flex min-h-[40px] items-center">
            <h2 className="font-galmuri text-[1.125rem] font-bold text-dark">도움말</h2>
          </div>

          <Link
            to="/dashboard?tour=1"
            className="mb-3 flex min-h-[48px] w-full items-center gap-3 bg-chip px-3 py-2.5 text-dark transition-colors hover:bg-primary-soft hover:text-on-primary-soft"
          >
            <PixelIcon name="eye" size={24} className="shrink-0" />
            <span className="flex-1 font-galmuri text-[0.9375rem] font-bold">
              화면 둘러보기 다시 보기
            </span>
            <PixelMark name="chevron" size={12} className="-rotate-90 shrink-0 text-sub" />
          </Link>

          <div className="px-dots">
            {HELP_ARTICLES.map((article, index) => {
              const isSelected = article.id === selected.id
              return (
                <div key={article.id} className={index > 0 ? 'px-dots' : ''}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(article.id)}
                    aria-current={isSelected ? 'true' : undefined}
                    className={`flex min-h-[44px] w-full min-w-0 items-start gap-3 px-3 py-3 text-left transition-colors ${
                      isSelected
                        ? 'bg-primary-soft text-on-primary-soft font-bold'
                        : 'text-dark hover:bg-chip'
                    }`}
                  >
                    <PixelIcon
                      name={article.icon}
                      size={24}
                      cat={article.icon === 'routine' ? 'routine' : undefined}
                      className="mt-0.5 shrink-0"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block font-galmuri text-sm leading-snug">
                        {article.title}
                      </span>
                      <span className={`mt-0.5 block text-xs leading-relaxed ${
                        isSelected ? 'text-on-primary-soft/90 font-normal' : 'text-sub font-normal'
                      }`}>
                        {article.summary}
                      </span>
                    </span>
                  </button>
                </div>
              )
            })}
          </div>
        </section>

        <article aria-label="도움말 읽기" className="px-frame min-w-0 bg-card p-6">
          <h3 className="flex items-center gap-2.5 font-galmuri text-lg font-bold text-dark">
            <PixelIcon
              name={selected.icon}
              size={24}
              cat={selected.icon === 'routine' ? 'routine' : undefined}
              className="shrink-0"
            />
            <span>{selected.title}</span>
          </h3>

          <div className="px-dots my-4" aria-hidden="true" />

          <p className="text-[0.9375rem] leading-relaxed text-dark">
            {selected.body}
          </p>

          {selected.id === 'ai' && (
            <div className="mt-6">
              <h4 className="font-galmuri text-sm font-bold text-dark">일일 AI 사용량 안내</h4>

              <div className="mt-3 flex items-center gap-2.5 bg-chip px-3.5 py-2.5">
                <PixelIcon name="energy" size={24} className="shrink-0" />
                <span className="flex-1 text-sm font-bold text-dark">{AI_TOTAL.label}</span>
                <CostValue points={AI_TOTAL.points} unit={AI_TOTAL.unit} />
              </div>

              <ul className="mt-2">
                {AI_COSTS.map((item, idx) => (
                  <li
                    key={item.label}
                    className={`flex min-h-[38px] items-center justify-between gap-3 px-2 py-1.5 ${
                      idx > 0 ? 'px-dots' : ''
                    }`}
                  >
                    <span className="text-sm text-dark">{item.label}</span>
                    <CostValue points={item.points} unit={item.unit} />
                  </li>
                ))}
              </ul>

              <p className="mt-3 text-xs text-sub">매일 자정(KST)에 초기화돼요.</p>
            </div>
          )}
        </article>
      </div>
    </div>
  )
}

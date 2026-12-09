import PixelIcon from '../common/PixelIcon'
import HotSpot from './HotSpot'
import { DEMO_DUMP_TEXT } from './sandboxData'

export default function SandboxDump({ onRun }) {
  return (
    <>
      <p className="sbx-lbl font-galmuri font-bold">
        이런 식으로 적으면 돼요
        <span className="sbx-ex bg-chip font-dungeon text-sub">예시</span>
        <HotSpot n={1} title="브레인덤프" className="sbx-hot-inline">
          할 일·약속·하고 싶은 일을 섞어서 줄글로 적으면 돼요. 정리는 덤핏이 해요.
        </HotSpot>
      </p>
      <div className="sbx-dumpbox px-frame bg-card select-none [--px-c:var(--line)]">{DEMO_DUMP_TEXT}</div>
      <div className="sbx-foot">
        <p className="sbx-hint">순서도, 문장도 상관없어요. 실제 서비스에선 여기에 직접 적어요.</p>
        <button type="button" onClick={onRun} className="sbx-go px-btn">
          AI로 정리하기
          <PixelIcon name="play" size={24} />
        </button>
      </div>
    </>
  )
}

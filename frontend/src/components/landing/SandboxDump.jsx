import PixelIcon from '../common/PixelIcon'
import HotSpot from './HotSpot'
import { DEMO_DUMP_TEXT } from './sandboxData'

export default function SandboxDump({ onRun }) {
  return (
    <>
      <p className="sbx-lbl font-galmuri font-bold">
        입력 예시
        <HotSpot n={1} title="브레인덤프" className="sbx-hot-inline">
          할 일·약속·하고 싶은 일을 섞어서 줄글로 적으면 돼요. 정리는 덤핏이 해요.
        </HotSpot>
      </p>
      <div className="sbx-dumpbox px-frame bg-card select-none [--px-c:var(--line)]">{DEMO_DUMP_TEXT}</div>
      <div className="sbx-foot">
        <p className="sbx-hint">순서나 형식을 맞추지 않고 적어도 돼요.</p>
        <button type="button" onClick={onRun} className="px-btn px-btn-lg">
          AI로 정리하기
          <PixelIcon name="play" size={24} />
        </button>
      </div>
    </>
  )
}

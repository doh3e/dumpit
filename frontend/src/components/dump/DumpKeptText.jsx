import { useId } from 'react'

/** 환불·만료 화면 아래 "적은 글"(시안 A7). 덤프에 저장된 원문을 줄바꿈 그대로 보인다. */
export default function DumpKeptText({ text }) {
  const id = useId()
  return (
    <>
      <p id={id} className="dump-keep-lbl font-galmuri font-bold">적은 글</p>
      <div role="group" aria-labelledby={id} className="dump-keep px-frame">{text}</div>
    </>
  )
}

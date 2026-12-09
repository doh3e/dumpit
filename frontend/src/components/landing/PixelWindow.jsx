export default function PixelWindow({ title, children }) {
  return (
    <div className="px-window" data-pop-bound>
      <div className="px-window-bar font-galmuri">
        <i aria-hidden="true" />
        <i aria-hidden="true" />
        <i aria-hidden="true" />
        <span>{title}</span>
      </div>
      {children}
    </div>
  )
}

function AnimatedSprite({ sprite, className, style }) {
  return (
    <div aria-hidden="true" className={`pixel-sprite ${className}`} style={style}>
      <div className="pixel-sprite-frame" style={{ width: '100%', height: '100%' }}>
        <img
          key={sprite.img}
          src={sprite.img}
          alt=""
          draggable="false"
          className="pixel-sprite-strip pixel-sprite-anim"
          style={{
            width: `${sprite.frames * 100}%`,
            height: '100%',
            left: 0,
            top: 0,
            '--sprite-frames': sprite.frames,
            '--sprite-duration': `${sprite.frames / (sprite.fps ?? 5)}s`,
            '--sprite-travel': '-100%',
          }}
        />
      </div>
    </div>
  )
}

export default function PixelSprite({ sprite, className = '', style }) {
  if (!sprite) return null
  if (!sprite.frames) {
    return (
      <img
        src={sprite.img}
        alt=""
        className={className}
        style={{ imageRendering: 'pixelated', ...style }}
      />
    )
  }
  return <AnimatedSprite sprite={sprite} className={className} style={style} />
}

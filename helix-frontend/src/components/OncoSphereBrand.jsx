import ICSRLogo from '../assets/ICSR-LOGO.png'

export default function OncoSphereBrand({ className = '' }) {
  return (
    <div className={`flex shrink-0 items-center gap-2 sm:gap-3 ${className}`}>
      <img
        src={ICSRLogo}
        alt="Onco Sphere Logo"
        className="h-8 w-8 shrink-0 object-contain bg-transparent sm:h-10 sm:w-10"
      />
      <span className="flex flex-col leading-none">
        <span
          className="text-base font-extrabold leading-[1.1] tracking-[-0.02em] text-[#f4f8ff] sm:text-lg"
          style={{ fontFamily: "'Plus Jakarta Sans', Inter, sans-serif" }}
        >
          Onco Sphere
        </span>
        <span className="mt-[2px] whitespace-nowrap text-[0.5rem] font-semibold uppercase leading-none tracking-[0.12em] text-[#35d6f2] sm:text-[0.62rem] sm:tracking-[0.22em]">
          CLINICAL INTELLIGENCE
        </span>
      </span>
    </div>
  )
}

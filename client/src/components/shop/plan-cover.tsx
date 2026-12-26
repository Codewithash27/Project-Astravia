import robotUrl from "@/assets/copilot/robot.webp";
import type { PlanId } from "@shared/plans";

/* The cover of each plan in the shop: the things you get, laid on a desk. Each bigger plan puts one more on it. */

const Notebook = ({ at }: { at: string }) => (
  <g transform={at}>
    <rect x="3" y="5" width="66" height="88" rx="4" fill="#000" opacity=".28" />
    <rect x="4" y="1" width="63" height="86" rx="2" fill="#efe8d8" />
    <rect width="64" height="88" rx="4" fill="#e9b949" />
    <rect width="11" height="88" rx="4" fill="#c4932b" />
    <rect x="20" y="13" width="35" height="24" rx="2.5" fill="#1d1830" />
    <path d="M33.5 19.5v11l9.500-5.500z" fill="#efe8d8" />
    <path d="M20 50h35M20 58h35M20 66h22" stroke="#8d6716" strokeWidth="2" strokeLinecap="round" />
  </g>
);

const ExamSheet = ({ at }: { at: string }) => (
  <g transform={at}>
    <rect x="3" y="4" width="62" height="84" rx="2" fill="#000" opacity=".26" />
    <rect width="62" height="84" rx="2" fill="#f7f3ea" />
    <path d="M9 12h26" stroke="#1d1830" strokeWidth="3" strokeLinecap="round" />
    <circle cx="50" cy="13" r="7" fill="none" stroke="#b8324f" strokeWidth="2" />
    <path d="M46.500 13l2.500 2.500 4.500-5" fill="none" stroke="#b8324f" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    {[28, 42, 56, 70].map((y, i) => (
      <g key={y}>
        <rect x="9" y={y - 4} width="8" height="8" rx="1.500" fill="none" stroke="#6b6580" strokeWidth="1.500" />
        {i !== 2 ? <path d={`M11 ${y}l2 2.200 4.500-5.500`} fill="none" stroke="#23725f" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /> : null}
        <path d={`M23 ${y}h${[28, 22, 30, 18][i]}`} stroke="#bdb6c6" strokeWidth="2.500" strokeLinecap="round" />
      </g>
    ))}
  </g>
);

const Certificate = ({ at }: { at: string }) => (
  <g transform={at}>
    <rect x="3" y="4" width="92" height="64" rx="2" fill="#000" opacity=".26" />
    <rect width="92" height="64" rx="2" fill="#fbf6e9" />
    <rect x="4.500" y="4.500" width="83" height="55" fill="none" stroke="#b9954a" strokeWidth="1.500" />
    <path d="M28 17h36" stroke="#1d1830" strokeWidth="3" strokeLinecap="round" />
    <path d="M20 29h52M26 37h40" stroke="#c9c0ab" strokeWidth="2.200" strokeLinecap="round" />
    <path d="M14 50h22" stroke="#8a8398" strokeWidth="1.500" strokeLinecap="round" />
    <path d="M67 50l-4 15 7-4 6 5 1-15z" fill="#8c2f45" />
    <circle cx="71" cy="47" r="8" fill="#b8324f" />
    <circle cx="71" cy="47" r="4.500" fill="none" stroke="#fbf6e9" strokeWidth="1.300" />
  </g>
);

const DESK: Record<PlanId, [string, string]> = {
  basic: ["#3c3596", "#2b2670"],
  plus: ["#1f6a6b", "#154b4d"],
  premium: ["#8c2f45", "#661f31"],
};

export function PlanCover({ plan }: { plan: PlanId }) {
  const [wall, desk] = DESK[plan];
  return (
    <svg className="shp-cover" viewBox="0 0 240 140" preserveAspectRatio="xMidYMid slice" aria-hidden>
      <rect width="240" height="140" fill={wall} />
      <rect y="104" width="240" height="36" fill={desk} />
      {plan === "basic" ? <Notebook at="translate(86 27) rotate(-5 32 44)" /> : null}
      {plan === "plus" ? (
        <>
          <Notebook at="translate(42 26) rotate(-8 32 44)" />
          <ExamSheet at="translate(92 24) rotate(3 31 42)" />
          <Certificate at="translate(118 60) rotate(-4 46 32) scale(.92)" />
        </>
      ) : null}
      {plan === "premium" ? (
        <>
          <Notebook at="translate(22 28) rotate(-9 32 44) scale(.94)" />
          <ExamSheet at="translate(66 24) rotate(2 31 42) scale(.96)" />
          <Certificate at="translate(66 70) rotate(-4 46 32) scale(.8)" />
          <ellipse cx="190" cy="126" rx="34" ry="6" fill="#000" opacity=".3" />
          <image href={robotUrl} x="146" y="38" width="88" height="88" />
        </>
      ) : null}
    </svg>
  );
}

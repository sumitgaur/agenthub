import {
  Briefcase,
  Code2,
  Compass,
  GraduationCap,
  Headphones,
  HeartPulse,
  PenTool,
  Search,
  Sparkles,
  TrendingUp,
  Wallet,
  Zap,
  type LucideProps,
} from "lucide-react";

const ICONS: Record<string, React.ComponentType<LucideProps>> = {
  Briefcase,
  TrendingUp,
  Search,
  GraduationCap,
  Code2,
  Zap,
  Wallet,
  Headphones,
  PenTool,
  Sparkles,
  Compass,
  HeartPulse,
};

export function CategoryIcon({ name, className }: { name: string; className?: string }) {
  const Icon = ICONS[name] || Sparkles;
  return <Icon className={className} />;
}

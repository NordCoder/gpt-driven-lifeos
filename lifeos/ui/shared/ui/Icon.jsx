import React from 'react';
import {
  Archive,
  Star,
  LayoutGrid,
  CalendarRange,
  ChartNoAxesColumnIncreasing,
  Bell,
  ShoppingCart,
  BookOpen,
  Cable,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  CircleCheck,
  Ellipsis,
  FolderKanban,
  Grid2X2,
  History,
  House,
  Inbox,
  Layers2,
  LayoutDashboard,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Sun,
  Tags,
  Target,
  Wallet,
} from 'lucide-react';

const icons = {
  reminders: Bell,
  shopping: ShoppingCart,
  home: House,
  today: Sun,
  tasks: CircleCheck,
  calendar: CalendarDays,
  week: CalendarRange,
  favorites: Star,
  browse: LayoutGrid,
  habits: ChartNoAxesColumnIncreasing,
  completed: CheckCircle2,
  archive: Archive,
  activity: History,
  inbox: Inbox,
  areas: Layers2,
  projects: FolderKanban,
  goals: Target,
  pages: LayoutDashboard,
  tags: Tags,
  journal: BookOpen,
  finance: Wallet,
  collections: Grid2X2,
  integrations: Cable,
  automations: Sparkles,
  search: Search,
  more: Ellipsis,
  plus: Plus,
  refresh: RefreshCw,
  'chevron-right': ChevronRight,
};

export function Icon({ name, children }) {
  const Glyph = icons[name || children] || Ellipsis;
  return (
    <span className="icon" aria-hidden="true">
      <Glyph size={18} strokeWidth={1.7} />
    </span>
  );
}

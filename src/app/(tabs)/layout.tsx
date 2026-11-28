import { TabBar } from "@/components/ui/TabBar";

export default function TabsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 overflow-hidden">
      {children}
      <TabBar />
    </div>
  );
}

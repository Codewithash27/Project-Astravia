import DashboardLayout from "@/components/layout/dashboard-layout";
import { AIChatInterface } from "@/components/ai/chat-interface";

export default function StudentAIAssistant() {
  return (
    <DashboardLayout>
      <div className="dsh aia-page">
        <AIChatInterface />
      </div>
    </DashboardLayout>
  );
}

import { getExamSlots } from "../../../lib/database";
import SlotManager from "./slot-manager";

export const dynamic = "force-dynamic";

export default async function SlotsPage() {
  const slots = await getExamSlots();
  return <SlotManager slots={slots} />;
}

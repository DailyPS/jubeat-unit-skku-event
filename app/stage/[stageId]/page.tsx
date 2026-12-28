import { notFound } from 'next/navigation';

/** The event shell renders the selected stage from the `/stage/[stageId]` URL. */
export function generateStaticParams() {
  return [1, 2, 3, 4].map((stageId) => ({ stageId: String(stageId) }));
}

export default async function StagePage({ params }: { params: Promise<{ stageId: string }> }) {
  const { stageId } = await params;
  const id = Number(stageId);
  if (!Number.isInteger(id) || id < 1 || id > 4) notFound();
  return null;
}

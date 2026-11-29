import { RecapClient } from './RecapClient';

export default async function RecapPage({ params }: { params: Promise<{ roomCode: string }> }) {
  const { roomCode } = await params;
  return <RecapClient roomCode={roomCode.toUpperCase()} />;
}

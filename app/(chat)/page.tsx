export default function ChatHomePage() {
  return (
    <div className="flex h-full w-full flex-col items-center justify-center p-6 text-center">
      <img src="/icon.svg" alt="Arctic Chat" className="mb-4 h-12 w-12 opacity-80" />
      <h2 className="text-lg font-semibold">Welcome to Arctic Chat v2</h2>
      <p className="mt-1 max-w-xs text-xs text-[var(--text-muted)]">
        Select a conversation from the sidebar or start a new DM or group chat.
      </p>
    </div>
  );
}

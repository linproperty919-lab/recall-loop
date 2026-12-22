// One-time microphone permission for the extension (side panels can't show the prompt).
const status = document.getElementById('status')!;
document.getElementById('allow')!.addEventListener('click', async () => {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach((t) => t.stop());
    status.textContent = 'Done. Go back to the side panel and press Speak. This tab will close.';
    setTimeout(() => window.close(), 2000);
  } catch {
    status.textContent = 'The microphone is blocked. Click the icon at the right of the address bar to allow it, then try again.';
  }
});

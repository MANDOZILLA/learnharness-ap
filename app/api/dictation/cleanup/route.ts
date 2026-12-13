/** POST /api/dictation/cleanup — AP fork: LLM cleanup of a dictated transcript. */
import { dictationCleanupPost } from "@/src/server";

export const dynamic = "force-dynamic";

export function POST(request: Request) {
	return dictationCleanupPost(request);
}

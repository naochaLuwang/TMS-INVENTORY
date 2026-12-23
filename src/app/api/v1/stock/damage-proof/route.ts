import { NextResponse } from "next/server";
import { canAny, getViewer } from "@/lib/auth/viewer";
import { createClient } from "@/lib/supabase/server";

const ALLOWED_TYPES = new Map<string, string>([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
]);

const MAX_BYTES = 5 * 1024 * 1024;

export async function POST(request: Request) {
  try {
    const viewer = await getViewer();
    if (!canAny(viewer, ["inventory.adjust"])) {
      return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    }

    const formData = await request.formData();
    const file = formData.get("file");
    const locationId = String(formData.get("locationId") ?? "").trim();

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Image file is required." },
        { status: 400 },
      );
    }
    if (!/^[0-9a-f-]{36}$/i.test(locationId)) {
      return NextResponse.json(
        { error: "Valid locationId is required." },
        { status: 400 },
      );
    }
    const ext = ALLOWED_TYPES.get(file.type);
    if (!ext) {
      return NextResponse.json(
        { error: "Only JPG, PNG, or WebP images are allowed." },
        { status: 400 },
      );
    }
    if (file.size > MAX_BYTES) {
      return NextResponse.json(
        { error: "Image must be 5 MB or smaller." },
        { status: 400 },
      );
    }

    const path = `${locationId}/${crypto.randomUUID()}.${ext}`;
    const supabase = await createClient();
    const buffer = new Uint8Array(await file.arrayBuffer());
    const { error } = await supabase.storage
      .from("damage-proofs")
      .upload(path, buffer, {
        contentType: file.type,
        upsert: false,
      });

    if (error) {
      return NextResponse.json(
        { error: "Could not upload proof image." },
        { status: 500 },
      );
    }

    return NextResponse.json({ path });
  } catch {
    return NextResponse.json(
      { error: "Could not upload proof image." },
      { status: 500 },
    );
  }
}

export async function GET(request: Request) {
  try {
    const viewer = await getViewer();
    if (
      !canAny(viewer, [
        "inventory.read",
        "inventory.adjust",
        "inventory.adjust.approve",
      ])
    ) {
      return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const path = searchParams.get("path")?.trim() ?? "";
    if (
      !path ||
      path.includes("..") ||
      !/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png|webp)$/i.test(path)
    ) {
      return NextResponse.json({ error: "Invalid path." }, { status: 400 });
    }

    const supabase = await createClient();
    const { data, error } = await supabase.storage
      .from("damage-proofs")
      .download(path);

    if (error || !data) {
      return NextResponse.json({ error: "Not found." }, { status: 404 });
    }

    const bytes = await data.arrayBuffer();
    return new NextResponse(bytes, {
      status: 200,
      headers: {
        "Content-Type": data.type || "image/jpeg",
        "Cache-Control": "private, max-age=300",
      },
    });
  } catch {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }
}

// The only authenticated destination is GitHub's Contents endpoint.
// Never follow redirects, send credentials to raw URLs or include them in backups.
export function repository(value: string) {
  const slug = value.trim();
  if (
    !/^[a-z0-9][a-z0-9-]{0,38}\/[a-z0-9_.-]{1,100}$/i.test(slug) ||
    /\/\.{1,2}$/.test(slug)
  )
    throw Error("請輸入 GitHub 帳號／儲存庫名稱");
  return slug;
}
export type Box = {
  key: CryptoKey;
  iv: Uint8Array;
  ciphertext: ArrayBuffer;
  repo: string;
};
export async function seal(repo: string, token: string): Promise<Box> {
  const key = await crypto.subtle.generateKey(
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: new TextEncoder().encode(repo) },
    key,
    new TextEncoder().encode(token),
  );
  return { key, iv, ciphertext, repo };
}
export async function unlock(repo: string, box?: Box) {
  if (!box || box.repo !== repo) throw Error("請在「單字庫」重新設定唯讀權杖");
  const plain = await crypto.subtle.decrypt(
    {
      name: "AES-GCM",
      iv: new Uint8Array(box.iv),
      additionalData: new TextEncoder().encode(repo),
    },
    box.key,
    box.ciphertext,
  );
  return new TextDecoder().decode(plain);
}
export async function download(
  repo: string,
  token: string,
  signal: AbortSignal,
) {
  if (!/^github_pat_[a-zA-Z0-9_]+$/.test(token))
    throw Error("請使用 Fine-grained 唯讀權杖");
  const res = await fetch(
    "https://api.github.com/repos/" +
      repository(repo) +
      "/contents/vocabulary.json?ref=main",
    {
      headers: {
        Accept: "application/vnd.github.raw+json",
        Authorization: "Bearer " + token,
      },
      credentials: "omit",
      cache: "no-store",
      redirect: "error",
      referrerPolicy: "no-referrer",
      signal,
    },
  );
  if (res.status === 401) throw Error("權杖無效或已到期，請重新設定");
  if (res.status === 403 || res.status === 404)
    throw Error(
      "請確認儲存庫名稱、main 分支、vocabulary.json 和 Contents 唯讀授權，或稍後再試",
    );
  if (!res.ok) throw Error("GitHub 無法讀取檔案（" + res.status + "）");
  return res.json();
}

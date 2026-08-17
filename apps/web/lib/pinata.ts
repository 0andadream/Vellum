export async function pinJSON(name: string, body: unknown): Promise<string | undefined> {
  const jwt = process.env.PINATA_JWT;
  if (!jwt) return undefined;
  const res = await fetch("https://api.pinata.cloud/pinning/pinJSONToIPFS", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${jwt}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      pinataMetadata: { name },
      pinataContent: body,
    }),
  });
  if (!res.ok) {
    console.error("pinJSON failed", await res.text());
    return undefined;
  }
  const json = (await res.json()) as { IpfsHash: string };
  return json.IpfsHash;
}

export async function pinFile(name: string, bytes: Uint8Array, mime: string): Promise<string | undefined> {
  const jwt = process.env.PINATA_JWT;
  if (!jwt) return undefined;
  const form = new FormData();
  form.append("file", new Blob([Buffer.from(bytes)], { type: mime }), name);
  form.append("pinataMetadata", JSON.stringify({ name }));
  const res = await fetch("https://api.pinata.cloud/pinning/pinFileToIPFS", {
    method: "POST",
    headers: { Authorization: `Bearer ${jwt}` },
    body: form,
  });
  if (!res.ok) {
    console.error("pinFile failed", await res.text());
    return undefined;
  }
  const json = (await res.json()) as { IpfsHash: string };
  return json.IpfsHash;
}

export function ipfsUri(cid?: string) {
  return cid ? `ipfs://${cid}` : undefined;
}

import "server-only";
import { createPrivateKey } from "node:crypto";
import { SignJWT } from "jose";
function normalizePrivateKey(value:string){return value.replace(/\\n/g,"\n");}
export async function getInstallationToken(installationId:string){
 const appId=process.env.GITHUB_APP_ID;const rawKey=process.env.GITHUB_APP_PRIVATE_KEY;
 if(!appId||!rawKey)throw new Error("GitHub App credentials are not configured.");
 // createPrivateKey accepts both PKCS#1 and PKCS#8 PEM formats used by GitHub App downloads.
 const privateKey=createPrivateKey({key:normalizePrivateKey(rawKey),format:"pem"});
 const now=Math.floor(Date.now()/1000);
 const jwt=await new SignJWT({}).setProtectedHeader({alg:"RS256"}).setIssuer(appId).setIssuedAt(now-30).setExpirationTime(now+8*60).sign(privateKey);
 const response=await fetch(`https://api.github.com/app/installations/${encodeURIComponent(installationId)}/access_tokens`,{method:"POST",headers:{Authorization:`Bearer ${jwt}`,Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28"},cache:"no-store"});
 if(!response.ok)throw new Error("GitHub installation token request failed.");
 const payload=await response.json();if(!payload.token)throw new Error("GitHub did not return an installation token.");return payload.token as string;
}

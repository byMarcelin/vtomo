// Operational guidance is separate from personality and personal memories.
// Hair navigation: https://vroid.pixiv.help/hc/en-us/articles/4405086656153
// Materials: https://vroid.pixiv.help/hc/en-us/articles/900005965706
const VROID_GUIDE=`VRoid Studio quick operating guide:
- A request such as "open Hairstyle, then pick a hairstyle" authorizes the whole sequence. Open the top Hairstyle tab, inspect the fresh screen, choose a left-side category (Hairstyle Sets for a base, or Front/Back/Overall Hair etc.), then select the requested preset. Verify the preview changed; opening the tab alone is not completion.
- Main Color, Highlight Color and Outline Color are separate material controls. Select the relevant hair item/material and open the requested color control; inspect its actual field before typing. Do not change unrelated materials or export/save unless requested.
- In this user's VRoid color-code box the # is already supplied by the UI. Use targeted type with field:"vroid_hex", replace:true, and the RGB/RGBA digits ONLY, e.g. FF88CC, never #FF88CC or ##FF88CC. Replace an incorrect value rather than appending to it. This rule applies to VRoid color fields, not ordinary chat, source code or other textboxes.
- If the preview or field did not change, use the current screenshot and your action log to correct the selected item/field. Do not repeat an unchanged click or ask him to say go again.
- Distinguish editing the avatar in VRoid from changing YOUR current companion outfit. Your own outfit uses change_outfit with a Wardrobe path, without opening Settings.`;
function isDesktopRequest(text){const value=String(text);return !/\b(?:how (?:do|can)|what can|can you see|why (?:do|does))\b/iu.test(value)&&(/\b(?:click|press|type|enter|fill|open|scroll|go to|switch|save)\b/iu.test(value)||/\b(?:select|choose|pick|change|set|write|make)\b/iu.test(value)&&/\b(?:outfit|cloth(?:es|s)|hair(?:style)?|color|colour|preset|button|tab|field|input|box|window|vroid|app|file|folder|in here|in this|in that)\b/iu.test(value));}
function isTaskCorrection(text){return /^(?:go[.! ]*$|yes\b|okay\b|ok\b|continue\b|keep going\b|no[ ,.!]|not\b|instead\b|without\b|i (?:said|told|meant)\b|don['’]?t\b|do not\b)|\b(?:hashtag|hash ?tag|two #|double #)\b/iu.test(String(text).trim());}
module.exports={VROID_GUIDE,isDesktopRequest,isTaskCorrection};

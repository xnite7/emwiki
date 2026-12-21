-- EM Wiki Catalog Tool loader: always runs the newest tool from emwiki.net
local req = (syn and syn.request) or (http and http.request) or http_request or request
local r = req({ Url = "https://emwiki.net/tools/catalog.lua?t=" .. os.time(), Method = "GET" })
assert(r and r.StatusCode == 200, "could not download the tool")
loadstring(r.Body, "EMWikiCatalogTool")()

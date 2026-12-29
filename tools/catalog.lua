--[[
    EM Wiki Catalog Tool  (run in Epic Minigames with your executor)

    - Reads workspace.WorkspaceVals.catalog
    - Compares it with emwiki.net and lists every item that is NOT on the website
    - Click an item to see everything the game has on it
    - Export a title as .svg, an item picture as .png, or send the item to the website

    Files are saved in your executor's workspace folder:  EMWikiTool/
    "Send to website" uses the catalog key stored in workspace/EMWikiTool/key.txt (never in this file).
    The key lets the tool add items, replace pictures and set the weekly rotations.
]]

local SITE = "https://emwiki.net"
local FOLDER = "EMWikiTool"
local CATALOG_KEY = ""
do
    local okRead, saved = pcall(function() return readfile(FOLDER .. "/key.txt") end)
    if okRead and type(saved) == "string" then CATALOG_KEY = (saved:gsub("%s+", "")) end
    if CATALOG_KEY == "" then
        warn("EM Wiki tool: no catalog key. Put it in workspace/" .. FOLDER .. "/key.txt (Send buttons need it).")
    end
end
local CATEGORIES = { "gears", "pets", "effects", "titles", "deaths" }

-- Gamepasses, bundles and coin packs: in the game but not wiki items
local SKIP = {}
for _, n in ipairs({
    "1,000 Coins", "150 Coins", "18,000 Coins", "2,600 Coins", "390 Coins", "46,000 Coins", "6,700 Coins",
    "30 Coins", "Christmas Bundle", "Daily Refresh", "Double Coins", "Easter Bundle", "Illumina",
    "Independence Day Bundle", "Party Premium", "Private Server Powers", "Second Effect", "Second Pet",
    "Starter Pack", "Valentine's Bundle", "Weekly Refresh", "x4 Controller Chance", "Halloween Bundle",
    "Play Rewards Plus", "Premium Chest", "Halloween Chest", "Christmas Chest", "VIP Pass",
}) do SKIP[n] = true end

------------------------------------------------------------------------ services
local HttpService = game:GetService("HttpService")
local TextService = game:GetService("TextService")
local MarketplaceService = game:GetService("MarketplaceService")
local UserInputService = game:GetService("UserInputService")
local CoreGui = game:GetService("CoreGui")

local httpRequest = (syn and syn.request) or (http and http.request) or http_request or request

if not game:IsLoaded() then game.Loaded:Wait() end

------------------------------------------------------------------------ helpers
local function trim(s) return ((tostring(s or ""):gsub("^%s+", ""):gsub("%s+$", ""))) end
local function norm(s) return trim(s):lower() end
local function safeName(s) return (tostring(s):gsub("[^%w%._%- ]", "_")) end

local function ensureFolder()
    if makefolder and isfolder and not isfolder(FOLDER) then pcall(makefolder, FOLDER) end
end

local function hex(c)
    return string.format("#%02x%02x%02x",
        math.floor(c.R * 255 + 0.5), math.floor(c.G * 255 + 0.5), math.floor(c.B * 255 + 0.5))
end

local function xmlEscape(s)
    return (tostring(s):gsub("&", "&amp;"):gsub("<", "&lt;"):gsub(">", "&gt;"):gsub('"', "&quot;"))
end

local function jsonDecode(s)
    local ok, data = pcall(function() return HttpService:JSONDecode(s) end)
    if ok then return data end
    return nil
end

local function fmt(v)
    local t = typeof(v)
    if t == "Color3" then return hex(v) end
    if t == "ColorSequence" then
        local parts = {}
        for _, k in ipairs(v.Keypoints) do
            parts[#parts + 1] = hex(k.Value) .. "@" .. string.format("%.2f", k.Time)
        end
        return "ColorSequence(" .. table.concat(parts, ", ") .. ")"
    end
    return tostring(v)
end

local function http(opts)
    if not httpRequest then return nil, "your executor has no request function" end
    local ok, res = pcall(httpRequest, opts)
    if not ok then return nil, tostring(res) end
    return res
end

------------------------------------------------------------------------ item details
local PROPS = {
    TextLabel = { "Text", "TextSize", "Font", "TextColor3" },
    TextButton = { "Text", "TextSize", "Font", "TextColor3" },
    TextBox = { "Text", "TextSize", "Font", "TextColor3" },
    ImageLabel = { "Image" }, ImageButton = { "Image" },
    Decal = { "Texture" }, Texture = { "Texture" },
    MeshPart = { "MeshId", "TextureID" }, SpecialMesh = { "MeshId", "TextureId" },
    Sound = { "SoundId" },
    UIStroke = { "Color", "Thickness" },
    UIGradient = { "Rotation", "Color" },
}

local function readProp(inst, name)
    local ok, v = pcall(function() return inst[name] end)
    if ok then return v end
    return nil
end

local function describeInstance(inst, rel)
    local parts = {}
    for k, v in pairs(inst:GetAttributes()) do parts[#parts + 1] = "@" .. k .. "=" .. fmt(v) end
    if inst:IsA("ValueBase") then parts[#parts + 1] = "Value=" .. fmt(readProp(inst, "Value")) end
    local list = PROPS[inst.ClassName]
    if list then
        for _, p in ipairs(list) do
            local v = readProp(inst, p)
            if v ~= nil and tostring(v) ~= "" then parts[#parts + 1] = p .. "=" .. fmt(v) end
        end
    end
    return rel .. " [" .. inst.ClassName .. "]" .. (#parts > 0 and ("   " .. table.concat(parts, ",  ")) or "")
end

local function dump(obj)
    local lines = { describeInstance(obj, obj.Name) }
    local desc = obj:GetDescendants()
    for i, d in ipairs(desc) do
        if i > 400 then
            lines[#lines + 1] = "... (" .. (#desc - 400) .. " more not shown)"
            break
        end
        local rel = d:GetFullName():sub(#obj:GetFullName() + 2)
        lines[#lines + 1] = "  " .. describeInstance(d, rel)
    end
    return lines
end

-- find a value/attribute whose name matches one of the Lua patterns
local function lookup(obj, pats)
    local function scan(inst)
        for k, v in pairs(inst:GetAttributes()) do
            local lk = k:lower()
            for _, p in ipairs(pats) do if lk:match(p) then return v end end
        end
        if inst:IsA("ValueBase") then
            local ln = inst.Name:lower()
            for _, p in ipairs(pats) do if ln:match(p) then return readProp(inst, "Value") end end
        end
    end
    local v = scan(obj)
    if v ~= nil then return v end
    for _, d in ipairs(obj:GetDescendants()) do
        v = scan(d)
        if v ~= nil then return v end
    end
end

local function assetFrom(v)
    if type(v) == "number" and v > 0 then return v end
    if type(v) == "string" then
        local n = v:match("rbxassetid://(%d+)") or v:match("[?&]id=(%d+)") or v:match("^(%d+)$")
        if n then return tonumber(n) end
    end
end

local function findImageAsset(obj)
    local function from(inst)
        if inst:IsA("ImageLabel") or inst:IsA("ImageButton") then return assetFrom(readProp(inst, "Image")) end
        if inst:IsA("Decal") or inst:IsA("Texture") then return assetFrom(readProp(inst, "Texture")) end
    end
    local a = from(obj)
    if a then return a end
    for _, d in ipairs(obj:GetDescendants()) do
        a = from(d)
        if a then return a end
    end
    return assetFrom(lookup(obj, { "icon", "image", "thumbnail" }))
end

local function findTextLabel(obj)
    local function ok(i) return (i:IsA("TextLabel") or i:IsA("TextButton")) and trim(i.Text) ~= "" end
    if ok(obj) then return obj end
    for _, d in ipairs(obj:GetDescendants()) do if ok(d) then return d end end
end

local CATEGORY_WORDS = {
    gear = "gears", gears = "gears", pet = "pets", pets = "pets", effect = "effects", effects = "effects",
    title = "titles", titles = "titles", death = "deaths", deaths = "deaths",
}

local function child(obj, name)
    local c = obj:FindFirstChild(name)
    if c and c:IsA("ValueBase") then return c.Value end
end

local MAX_PRICE = 9999999
local PLACEHOLDER_PIC = 281754128 -- the generic "title" picture, never a real item picture

-- Roblox font file names drop the spaces ("GrenzeGotisch"); the site's fonts use
-- the real family names ("Grenze Gotisch").
local FONT_NAMES = {
    GrenzeGotisch = "Grenze Gotisch", AccanthisADFStd = "Accanthis ADF Std", LuckiestGuy = "Luckiest Guy",
    ComicNeueAngular = "Comic Neue Angular", PermanentMarker = "Permanent Marker", PressStart2P = "Press Start 2P",
}
local function cssFont(name)
    if FONT_NAMES[name] then return FONT_NAMES[name] end
    if name == "BuilderSans" then return name end
    return (name:gsub("(%l)(%u)", "%1 %2"))
end

local function analyze(obj)
    local info = { obj = obj, lines = dump(obj) }
    local pic = child(obj, "pic")
    info.picId = (type(pic) == "number" and pic > 0) and math.floor(pic) or nil
    local cat = CATEGORY_WORDS[tostring(child(obj, "cat") or ""):lower()] or ""
    if cat == "titles" or info.picId == PLACEHOLDER_PIC then info.picId = nil end
    local price = child(obj, "price")
    local priceText = ""
    if type(price) == "number" and price > 0 and price <= MAX_PRICE then
        priceText = tostring(math.floor(price))
    end
    local maker = child(obj, "maker")
    local tradable = child(obj, "Tradeable")
    info.fields = {
        name = obj.Name,
        category = cat,
        price = priceText,
        from = "",
        maker = maker ~= nil and tostring(maker) or "",
        font = "Arimo",
    }
    info.tradable = tradable ~= false
    if cat == "titles" then
        local folder = game:GetService("ReplicatedStorage"):FindFirstChild("titles")
        info.titleModel = folder and folder:FindFirstChild(obj.Name)
        local over = child(obj, "textoverride")
        info.titleText = (over and trim(over) ~= "") and trim(over) or nil
        if info.titleModel then
            for _, d in ipairs(info.titleModel:GetDescendants()) do
                if d:IsA("TextLabel") then
                    local ok, fam = pcall(function() return tostring(d.FontFace.Family) end)
                    local name = ok and fam:match("([^/]+)%.json$")
                    if name and name ~= "Arial" then info.fields.font = cssFont(name) break end
                end
            end
        end
    end
    info.isNew = true
    return info
end

------------------------------------------------------------------------ pictures
local function thumbBytes(assetId)
    for _ = 1, 4 do
        local r = http({
            Url = "https://thumbnails.roblox.com/v1/assets?assetIds=" .. assetId
                .. "&returnPolicy=PlaceHolder&size=420x420&format=Png&isCircular=false",
            Method = "GET",
        })
        local data = r and r.Body and jsonDecode(r.Body)
        local d = data and data.data and data.data[1]
        if d and d.state == "Completed" and d.imageUrl then
            local img = http({ Url = d.imageUrl, Method = "GET" })
            if img and img.Body and #img.Body > 0 then return img.Body end
        end
        task.wait(1)
    end
end

-- Item picture as PNG bytes: the item's "pic" asset (rbxassetid://<pic>)
local function imageBytes(info)
    if info.bytes then return info.bytes end
    if info.picId and info.picId ~= PLACEHOLDER_PIC then info.bytes = thumbBytes(info.picId) end
    return info.bytes
end

------------------------------------------------------------------------ title svg
local function gradientDef(id, g)
    local stops = {}
    for _, k in ipairs(g.Color.Keypoints) do
        stops[#stops + 1] = string.format('<stop offset="%d%%" stop-color="%s"/>',
            math.floor(k.Time * 100 + 0.5), hex(k.Value))
    end
    return string.format('<linearGradient id="%s" gradientTransform="rotate(%d .5 .5)">%s</linearGradient>',
        id, math.floor(g.Rotation + 0.5), table.concat(stops))
end

-- layers: every TextLabel under the title model, back to front
local function titleLayers(info)
    local model = info.titleModel
    if not model then return nil end
    local nested, root = {}, nil
    for _, d in ipairs(model:GetDescendants()) do
        if d:IsA("TextLabel") then
            if d.Parent:IsA("TextLabel") then nested[#nested + 1] = d else root = root or d end
        end
    end
    local list = #nested > 0 and nested or (root and { root } or nil)
    if not list then return nil end
    -- Draw order: Roblox paints lower ZIndex first. Same ZIndex: widest stroke at
    -- the back, so an outline layer never covers the text in front of it.
    local function strokeOf(l)
        local st = l:FindFirstChildOfClass("UIStroke")
        return (st and st.Enabled ~= false and st.Transparency < 1) and st.Thickness or 0
    end
    local visible = {}
    for i, l in ipairs(list) do
        if l.Visible and (l.TextTransparency < 1 or strokeOf(l) > 0) then
            visible[#visible + 1] = { l = l, i = i, z = l.ZIndex, w = strokeOf(l) }
        end
    end
    if #visible == 0 then visible = { { l = list[1], i = 1, z = 0, w = 0 } } end
    table.sort(visible, function(a, b)
        if a.z ~= b.z then return a.z < b.z end
        if a.w ~= b.w then return a.w > b.w end
        return a.i < b.i
    end)
    local out = {}
    for _, v in ipairs(visible) do out[#out + 1] = v.l end
    return out
end

local function titleSvg(info)
    local layers = titleLayers(info)
    if not layers then return nil, "no title found in ReplicatedStorage.titles for this item" end
    local text = info.titleText or layers[1].Text
    if trim(text) == "" then text = info.obj.Name end
    local size = 48
    for _, l in ipairs(layers) do if l.TextSize > 14 then size = l.TextSize break end end
    local width = size * #text * 0.55
    pcall(function()
        width = TextService:GetTextSize(text, size, Enum.Font.Arimo, Vector2.new(10000, 10000)).X
    end)
    -- Measure with the title's own font so the picture isn't cut off or padded
    pcall(function()
        local p = Instance.new("GetTextBoundsParams")
        p.Text, p.Size, p.Width = text, size, 10000
        p.Font = layers[#layers].FontFace
        width = TextService:GetTextBoundsAsync(p).X
    end)
    width = math.max(width, size * 0.5)
    local font = trim(info.fields.font) ~= "" and trim(info.fields.font) or "Arimo"

    local defs, texts = {}, {}
    for i, l in ipairs(layers) do
        local fill, strokeAttr, strokeW = hex(l.TextColor3), nil, 0
        local fillGrad, strokeGrad, stroke
        for _, c in ipairs(l:GetChildren()) do
            if c:IsA("UIGradient") then fillGrad = c end
            if c:IsA("UIStroke") then stroke = c end
        end
        if stroke then
            for _, c in ipairs(stroke:GetChildren()) do if c:IsA("UIGradient") then strokeGrad = c end end
        end
        if fillGrad then
            defs[#defs + 1] = gradientDef("f" .. i, fillGrad)
            fill = "url(#f" .. i .. ")"
        end
        if stroke then
            local t = stroke.Thickness
            strokeW = t < 1 and (t * size * 2) or (t * 2)
            strokeAttr = hex(stroke.Color)
            if strokeGrad then
                defs[#defs + 1] = gradientDef("s" .. i, strokeGrad)
                strokeAttr = "url(#s" .. i .. ")"
            end
        end
        local bits = ""
        if strokeAttr then
            bits = string.format(' stroke="%s" stroke-width="%.2f" paint-order="stroke" stroke-miterlimit="3"', strokeAttr, strokeW)
            if stroke.Transparency > 0 then bits = bits .. string.format(' stroke-opacity="%.2f"', 1 - stroke.Transparency) end
        end
        if l.TextTransparency > 0 then bits = bits .. string.format(' fill-opacity="%.2f"', 1 - l.TextTransparency) end
        texts[#texts + 1] = string.format('<text x="500" y="500" text-anchor="middle"%s fill="%s">%s</text>',
            bits, fill, xmlEscape(text))
    end

    local pad = 4 + size * 0.15
    local vx, vy = 500 - width / 2 - pad, 500 - size * 1.07
    local vw, vh = width + pad * 2, size * 1.45
    local outH = math.max(20, math.min(120, math.floor(200 * vh / vw + 0.5)))
    return string.format(
        '<svg width="200" height="%d" viewBox="%.4f %.4f %.4f %.4f" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid meet" style="font:700 %dpx \'%s\'">%s%s</svg>',
        outH, vx, vy, vw, vh, math.floor(size + 0.5), font,
        #defs > 0 and ("<defs>" .. table.concat(defs) .. "</defs>") or "", table.concat(texts))
end

------------------------------------------------------------------------ website
local siteNames, siteCount = {}, 0

local function loadSite()
    local r, err = http({ Url = SITE .. "/api/items?limit=2500", Method = "GET" })
    if not r then return false, err end
    if r.StatusCode ~= 200 then return false, "website answered " .. tostring(r.StatusCode) end
    local data = jsonDecode(r.Body)
    if not data or not data.items then return false, "could not read the website's item list" end
    siteNames, siteCount = {}, 0
    for _, it in ipairs(data.items) do
        if it.name then
            siteNames[norm(it.name)] = true
            siteCount = siteCount + 1
        end
    end
    return true
end

local function uploadPng(bytes, name)
    local boundary = "----emwiki" .. tostring(math.random(100000000, 999999999))
    local body = "--" .. boundary .. "\r\n"
        .. 'Content-Disposition: form-data; name="file"; filename="' .. safeName(name) .. '.png"\r\n'
        .. "Content-Type: image/png\r\n\r\n" .. bytes .. "\r\n--" .. boundary .. "--\r\n"
    local r, err = http({
        Url = SITE .. "/api/images/upload", Method = "POST",
        Headers = { ["X-Catalog-Key"] = CATALOG_KEY, ["Content-Type"] = "multipart/form-data; boundary=" .. boundary },
        Body = body,
    })
    if not r then return nil, err end
    local data = jsonDecode(r.Body or "")
    if r.StatusCode == 401 or r.StatusCode == 403 then return nil, "the website rejected the catalog key" end
    if not data or not data.url then return nil, "picture upload failed (" .. tostring(r.StatusCode) .. ")" end
    return data.url
end

local function createItem(payload)
    local r, err = http({
        Url = SITE .. "/api/items", Method = "POST",
        Headers = { ["X-Catalog-Key"] = CATALOG_KEY, ["Content-Type"] = "application/json" },
        Body = HttpService:JSONEncode(payload),
    })
    if not r then return nil, err end
    if r.StatusCode == 401 or r.StatusCode == 403 then return nil, "the website rejected the catalog key" end
    local data = jsonDecode(r.Body or "")
    if data and data.success then return data.id end
    return nil, (data and data.error) or ("website answered " .. tostring(r.StatusCode))
end

------------------------------------------------------------------------ catalog
local function replaceArt(payload)
    local r, err = http({
        Url = SITE .. "/api/items/art", Method = "POST",
        Headers = { ["X-Catalog-Key"] = CATALOG_KEY, ["Content-Type"] = "application/json" },
        Body = HttpService:JSONEncode(payload),
    })
    if not r then return nil, err end
    if r.StatusCode == 401 or r.StatusCode == 403 then return nil, "the website rejected the catalog key" end
    local data = jsonDecode(r.Body or "")
    if data and data.success then return data.id end
    return nil, (data and data.error) or ("website answered " .. tostring(r.StatusCode))
end

local function sendRotation(kind, items)
    local r, err = http({
        Url = SITE .. "/api/items/rotation", Method = "POST",
        Headers = { ["X-Catalog-Key"] = CATALOG_KEY, ["Content-Type"] = "application/json" },
        Body = HttpService:JSONEncode({ kind = kind, items = items }),
    })
    if not r then return nil, err end
    if r.StatusCode == 401 or r.StatusCode == 403 then return nil, "the website rejected the catalog key" end
    local data = jsonDecode(r.Body or "")
    if data and data.success then return true end
    return nil, (data and data.error) or ("website answered " .. tostring(r.StatusCode))
end

local workspaceVals = workspace:FindFirstChild("WorkspaceVals")
local catalog = workspaceVals and workspaceVals:FindFirstChild("catalog")
if not catalog then
    warn("EM Wiki tool: catalog not found in workspace.WorkspaceVals (are you in Epic Minigames?)")
    return
end

local entries, byName = {}, {}
local function readCatalog()
    entries, byName = {}, {}
    for _, obj in ipairs(catalog:GetChildren()) do
        if not byName[obj.Name] then
            local e = { name = obj.Name, obj = obj, skip = SKIP[obj.Name] == true }
            byName[obj.Name] = e
            entries[#entries + 1] = e
        end
    end
    table.sort(entries, function(a, b) return a.name:lower() < b.name:lower() end)
end
readCatalog()

------------------------------------------------------------------------ interface
local BG, PANEL, FIELD = Color3.fromRGB(22, 24, 31), Color3.fromRGB(31, 34, 44), Color3.fromRGB(40, 44, 57)
local TEXT, DIM = Color3.fromRGB(235, 238, 245), Color3.fromRGB(140, 148, 165)
local ACCENT, GREEN, RED = Color3.fromRGB(88, 140, 255), Color3.fromRGB(46, 204, 113), Color3.fromRGB(235, 87, 87)

local function mk(class, props, parent)
    local o = Instance.new(class)
    for k, v in pairs(props or {}) do o[k] = v end
    if parent then o.Parent = parent end
    return o
end

local function round(o, r) mk("UICorner", { CornerRadius = UDim.new(0, r or 8) }, o) return o end

local hui = (gethui and gethui()) or CoreGui
local old = hui:FindFirstChild("EMWikiCatalogTool")
if old then old:Destroy() end

local gui = mk("ScreenGui", { Name = "EMWikiCatalogTool", ResetOnSpawn = false, IgnoreGuiInset = true, DisplayOrder = 999 })
if syn and syn.protect_gui then pcall(syn.protect_gui, gui) end
gui.Parent = hui

local win = round(mk("Frame", {
    Size = UDim2.fromOffset(940, 600), AnchorPoint = Vector2.new(0.5, 0.5),
    Position = UDim2.fromScale(0.5, 0.5), BackgroundColor3 = BG, BorderSizePixel = 0, ClipsDescendants = true,
}, gui), 12)

-- title bar (drag handle)
local bar = mk("Frame", { Size = UDim2.new(1, 0, 0, 38), BackgroundColor3 = PANEL, BorderSizePixel = 0 }, win)
mk("TextLabel", {
    Size = UDim2.new(0, 260, 1, 0), Position = UDim2.fromOffset(14, 0), BackgroundTransparency = 1,
    Text = "EM Wiki  ·  Catalog Tool", TextColor3 = TEXT, Font = Enum.Font.GothamBold, TextSize = 15,
    TextXAlignment = Enum.TextXAlignment.Left,
}, bar)
local summary = mk("TextLabel", {
    Size = UDim2.new(1, -330, 1, 0), Position = UDim2.fromOffset(270, 0), BackgroundTransparency = 1,
    Text = "loading…", TextColor3 = DIM, Font = Enum.Font.Gotham, TextSize = 12,
    TextXAlignment = Enum.TextXAlignment.Right,
}, bar)
local closeBtn = mk("TextButton", {
    Size = UDim2.fromOffset(38, 38), Position = UDim2.new(1, -38, 0, 0), BackgroundTransparency = 1,
    Text = "✕", TextColor3 = TEXT, Font = Enum.Font.GothamBold, TextSize = 16,
}, bar)
closeBtn.MouseButton1Click:Connect(function() gui:Destroy() end)

do -- dragging
    local dragging, startPos, startMouse
    bar.InputBegan:Connect(function(i)
        if i.UserInputType == Enum.UserInputType.MouseButton1 or i.UserInputType == Enum.UserInputType.Touch then
            dragging, startMouse, startPos = true, i.Position, win.Position
        end
    end)
    UserInputService.InputChanged:Connect(function(i)
        if dragging and (i.UserInputType == Enum.UserInputType.MouseMovement or i.UserInputType == Enum.UserInputType.Touch) then
            local d = i.Position - startMouse
            win.Position = UDim2.new(startPos.X.Scale, startPos.X.Offset + d.X, startPos.Y.Scale, startPos.Y.Offset + d.Y)
        end
    end)
    UserInputService.InputEnded:Connect(function(i)
        if i.UserInputType == Enum.UserInputType.MouseButton1 or i.UserInputType == Enum.UserInputType.Touch then dragging = false end
    end)
end

-- left column: search, filters, list
local left = mk("Frame", { Size = UDim2.new(0, 320, 1, -38), Position = UDim2.fromOffset(0, 38), BackgroundTransparency = 1 }, win)
local search = round(mk("TextBox", {
    Size = UDim2.new(1, -16, 0, 30), Position = UDim2.fromOffset(8, 8), BackgroundColor3 = FIELD,
    PlaceholderText = "Search items…", Text = "", TextColor3 = TEXT, PlaceholderColor3 = DIM,
    Font = Enum.Font.Gotham, TextSize = 13, ClearTextOnFocus = false, TextXAlignment = Enum.TextXAlignment.Left,
}, left), 8)
mk("UIPadding", { PaddingLeft = UDim.new(0, 10) }, search)

local function toggle(text, x, on)
    local b = round(mk("TextButton", {
        Size = UDim2.new(0.5, -12, 0, 26), Position = UDim2.new(x, x == 0 and 8 or 4, 0, 44),
        BackgroundColor3 = on and ACCENT or FIELD, Text = text, TextColor3 = TEXT, Font = Enum.Font.GothamMedium, TextSize = 12,
    }, left), 8)
    return b
end
local missingOnly, hideSkip = true, true
local btnMissing = toggle("Not on website", 0, true)
local btnSkip = toggle("Hide bundles / coins", 0.5, true)

local listFrame = mk("ScrollingFrame", {
    Size = UDim2.new(1, -16, 1, -146), Position = UDim2.fromOffset(8, 78), BackgroundColor3 = PANEL, BorderSizePixel = 0,
    ScrollBarThickness = 6, CanvasSize = UDim2.new(), AutomaticCanvasSize = Enum.AutomaticSize.Y,
}, left)
round(listFrame, 8)
mk("UIListLayout", { Padding = UDim.new(0, 2), SortOrder = Enum.SortOrder.LayoutOrder }, listFrame)
mk("UIPadding", { PaddingTop = UDim.new(0, 4), PaddingBottom = UDim.new(0, 4), PaddingLeft = UDim.new(0, 4), PaddingRight = UDim.new(0, 8) }, listFrame)
local btnWeekly = round(mk("TextButton", {
    Size = UDim2.new(0.5, -12, 0, 26), Position = UDim2.new(0, 8, 1, -64), BackgroundColor3 = GREEN,
    Text = "Send weekly shop", TextColor3 = TEXT, Font = Enum.Font.GothamMedium, TextSize = 12,
}, left), 8)
local btnStar = round(mk("TextButton", {
    Size = UDim2.new(0.5, -12, 0, 26), Position = UDim2.new(0.5, 4, 1, -64), BackgroundColor3 = GREEN,
    Text = "Send star rotation", TextColor3 = TEXT, Font = Enum.Font.GothamMedium, TextSize = 12,
}, left), 8)
local copyList = round(mk("TextButton", {
    Size = UDim2.new(1, -16, 0, 26), Position = UDim2.new(0, 8, 1, -32), BackgroundColor3 = FIELD,
    Text = "Copy list of items not on website", TextColor3 = TEXT, Font = Enum.Font.GothamMedium, TextSize = 12,
}, left), 8)

-- right column: details
local right = mk("ScrollingFrame", {
    Size = UDim2.new(1, -328, 1, -46), Position = UDim2.fromOffset(328, 42), BackgroundTransparency = 1, BorderSizePixel = 0,
    ScrollBarThickness = 6, CanvasSize = UDim2.new(), AutomaticCanvasSize = Enum.AutomaticSize.Y,
}, win)
mk("UIListLayout", { Padding = UDim.new(0, 8), SortOrder = Enum.SortOrder.LayoutOrder }, right)
mk("UIPadding", { PaddingRight = UDim.new(0, 10), PaddingBottom = UDim.new(0, 10) }, right)

local order = 0
local function nextOrder() order = order + 1 return order end

local head = mk("Frame", { Size = UDim2.new(1, 0, 0, 128), BackgroundTransparency = 1, LayoutOrder = nextOrder() }, right)
local preview = round(mk("ImageLabel", {
    Size = UDim2.fromOffset(120, 120), BackgroundColor3 = PANEL, BorderSizePixel = 0, ScaleType = Enum.ScaleType.Fit, Image = "",
}, head), 10)
local previewNote = mk("TextLabel", {
    Size = UDim2.fromScale(1, 1), BackgroundTransparency = 1, Text = "pick an item", TextColor3 = DIM,
    Font = Enum.Font.Gotham, TextSize = 12, TextWrapped = true,
}, preview)
local titleLbl = mk("TextLabel", {
    Size = UDim2.new(1, -136, 0, 28), Position = UDim2.fromOffset(136, 4), BackgroundTransparency = 1, Text = "",
    TextColor3 = TEXT, Font = Enum.Font.GothamBold, TextSize = 20, TextXAlignment = Enum.TextXAlignment.Left, TextTruncate = Enum.TextTruncate.AtEnd,
}, head)
local subLbl = mk("TextLabel", {
    Size = UDim2.new(1, -136, 0, 60), Position = UDim2.fromOffset(136, 34), BackgroundTransparency = 1, Text = "",
    TextColor3 = DIM, Font = Enum.Font.Gotham, TextSize = 12, TextXAlignment = Enum.TextXAlignment.Left,
    TextYAlignment = Enum.TextYAlignment.Top, TextWrapped = true,
}, head)

local fieldBoxes = {}
local function fieldRow(label, key)
    local row = mk("Frame", { Size = UDim2.new(1, 0, 0, 30), BackgroundTransparency = 1, LayoutOrder = nextOrder() }, right)
    mk("TextLabel", {
        Size = UDim2.new(0, 84, 1, 0), BackgroundTransparency = 1, Text = label, TextColor3 = DIM,
        Font = Enum.Font.GothamMedium, TextSize = 12, TextXAlignment = Enum.TextXAlignment.Left,
    }, row)
    local box = round(mk("TextBox", {
        Size = UDim2.new(1, -90, 1, 0), Position = UDim2.fromOffset(90, 0), BackgroundColor3 = FIELD, Text = "",
        TextColor3 = TEXT, Font = Enum.Font.Gotham, TextSize = 13, ClearTextOnFocus = false,
        TextXAlignment = Enum.TextXAlignment.Left,
    }, row), 8)
    mk("UIPadding", { PaddingLeft = UDim.new(0, 10) }, box)
    fieldBoxes[key] = box
    return box
end
fieldRow("Name", "name")
-- category cycles through the website's categories on click
local catRow = mk("Frame", { Size = UDim2.new(1, 0, 0, 30), BackgroundTransparency = 1, LayoutOrder = nextOrder() }, right)
mk("TextLabel", {
    Size = UDim2.new(0, 84, 1, 0), BackgroundTransparency = 1, Text = "Category", TextColor3 = DIM,
    Font = Enum.Font.GothamMedium, TextSize = 12, TextXAlignment = Enum.TextXAlignment.Left,
}, catRow)
local catBtn = round(mk("TextButton", {
    Size = UDim2.new(1, -90, 1, 0), Position = UDim2.fromOffset(90, 0), BackgroundColor3 = FIELD, Text = "",
    TextColor3 = TEXT, Font = Enum.Font.Gotham, TextSize = 13,
}, catRow), 8)
fieldRow("Price/code", "price")
fieldRow("From", "from")
fieldRow("Maker", "maker")
fieldRow("SVG font", "font")

local tradRow = mk("Frame", { Size = UDim2.new(1, 0, 0, 30), BackgroundTransparency = 1, LayoutOrder = nextOrder() }, right)
mk("TextLabel", {
    Size = UDim2.new(0, 84, 1, 0), BackgroundTransparency = 1, Text = "Tradable", TextColor3 = DIM,
    Font = Enum.Font.GothamMedium, TextSize = 12, TextXAlignment = Enum.TextXAlignment.Left,
}, tradRow)
local tradBtn = round(mk("TextButton", {
    Size = UDim2.new(1, -90, 1, 0), Position = UDim2.fromOffset(90, 0), BackgroundColor3 = FIELD, Text = "",
    TextColor3 = TEXT, Font = Enum.Font.Gotham, TextSize = 13,
}, tradRow), 8)

local newRow = mk("Frame", { Size = UDim2.new(1, 0, 0, 30), BackgroundTransparency = 1, LayoutOrder = nextOrder() }, right)
mk("TextLabel", {
    Size = UDim2.new(0, 84, 1, 0), BackgroundTransparency = 1, Text = "New tag", TextColor3 = DIM,
    Font = Enum.Font.GothamMedium, TextSize = 12, TextXAlignment = Enum.TextXAlignment.Left,
}, newRow)
local newBtn = round(mk("TextButton", {
    Size = UDim2.new(1, -90, 1, 0), Position = UDim2.fromOffset(90, 0), BackgroundColor3 = FIELD, Text = "",
    TextColor3 = TEXT, Font = Enum.Font.Gotham, TextSize = 13,
}, newRow), 8)

local actions = mk("Frame", { Size = UDim2.new(1, 0, 0, 34), BackgroundTransparency = 1, LayoutOrder = nextOrder() }, right)
mk("UIListLayout", { FillDirection = Enum.FillDirection.Horizontal, Padding = UDim.new(0, 6) }, actions)
local function action(text, color)
    return round(mk("TextButton", {
        Size = UDim2.new(0.25, -5, 1, 0), BackgroundColor3 = color or FIELD, Text = text, TextColor3 = TEXT,
        Font = Enum.Font.GothamMedium, TextSize = 12, TextWrapped = true,
    }, actions), 8)
end
local btnSvg = action("Export title SVG")
local btnPng = action("Export item PNG")
local btnSend = action("Send to website", ACCENT)
local btnCopy = action("Copy details")

local statusLbl = mk("TextLabel", {
    Size = UDim2.new(1, 0, 0, 34), BackgroundTransparency = 1, Text = "", TextColor3 = DIM, Font = Enum.Font.Gotham,
    TextSize = 12, TextWrapped = true, TextXAlignment = Enum.TextXAlignment.Left, TextYAlignment = Enum.TextYAlignment.Top,
    LayoutOrder = nextOrder(),
}, right)

mk("TextLabel", {
    Size = UDim2.new(1, 0, 0, 18), BackgroundTransparency = 1, Text = "Everything the game has on this item", TextColor3 = DIM,
    Font = Enum.Font.GothamMedium, TextSize = 12, TextXAlignment = Enum.TextXAlignment.Left, LayoutOrder = nextOrder(),
}, right)
local rawBox = round(mk("TextLabel", {
    Size = UDim2.new(1, 0, 0, 40), AutomaticSize = Enum.AutomaticSize.Y, BackgroundColor3 = PANEL, Text = "",
    TextColor3 = TEXT, Font = Enum.Font.Code, TextSize = 12, TextWrapped = true, RichText = false,
    TextXAlignment = Enum.TextXAlignment.Left, TextYAlignment = Enum.TextYAlignment.Top, LayoutOrder = nextOrder(),
}, right), 8)
mk("UIPadding", { PaddingLeft = UDim.new(0, 8), PaddingRight = UDim.new(0, 8), PaddingTop = UDim.new(0, 6), PaddingBottom = UDim.new(0, 6) }, rawBox)

------------------------------------------------------------------------ behaviour
local current, infoCache, previewCount = nil, {}, 0

local function status(text, color)
    statusLbl.Text = text
    statusLbl.TextColor3 = color or DIM
end

local function setClipboard(s)
    local fn = setclipboard or toclipboard
    if fn then pcall(fn, s) return true end
    return false
end

local function infoFor(e)
    if not infoCache[e.name] then infoCache[e.name] = analyze(e.obj) end
    return infoCache[e.name]
end

local function readFields(info)
    for key, box in pairs(fieldBoxes) do info.fields[key] = trim(box.Text) end
end

local function showCategory(info)
    local c = info.fields.category
    catBtn.Text = (c ~= "" and c or "— click to choose —")
    catBtn.TextColor3 = c ~= "" and TEXT or RED
end

catBtn.MouseButton1Click:Connect(function()
    if not current then return end
    local info = infoFor(current)
    local idx = 0
    for i, c in ipairs(CATEGORIES) do if c == info.fields.category then idx = i end end
    info.fields.category = CATEGORIES[(idx % #CATEGORIES) + 1]
    showCategory(info)
end)

local function showTradable(info)
    tradBtn.Text = info.tradable and "yes" or "no (won't get the tradable tag)"
end
tradBtn.MouseButton1Click:Connect(function()
    if not current then return end
    local info = infoFor(current)
    info.tradable = not info.tradable
    showTradable(info)
end)

local function showNew(info)
    newBtn.Text = info.isNew and "yes" or "no"
end
newBtn.MouseButton1Click:Connect(function()
    if not current then return end
    local info = infoFor(current)
    info.isNew = not info.isNew
    showNew(info)
end)

local titleClone = nil
local function showTitlePreview(info)
    if titleClone then titleClone:Destroy() titleClone = nil end
    if not info.titleModel then return false end
    local root
    for _, d in ipairs(info.titleModel:GetDescendants()) do
        if d:IsA("TextLabel") and not d.Parent:IsA("TextLabel") then root = d break end
    end
    if not root then return false end
    local clone = root:Clone()
    clone.AnchorPoint = Vector2.new(0.5, 0.5)
    clone.Position = UDim2.fromScale(0.5, 0.5)
    clone.Size = UDim2.new(0.95, 0, 0, 40)
    clone.BackgroundTransparency = 1
    clone.ZIndex = 5
    local function fix(l)
        if info.titleText then l.Text = info.titleText end
        for _, c in ipairs(l:GetChildren()) do
            if c:IsA("UIStroke") and c.Thickness < 1 then c.Thickness = c.Thickness * 40 end
            if c:IsA("TextLabel") then fix(c) end
        end
    end
    fix(clone)
    clone.Parent = preview
    titleClone = clone
    return true
end

local function selectEntry(e)
    if current then readFields(infoFor(current)) end
    current = e
    local info = infoFor(e)
    for key, box in pairs(fieldBoxes) do box.Text = info.fields[key] or "" end
    showCategory(info)
    showTradable(info)
    showNew(info)
    titleLbl.Text = e.name
    local bits = { info.obj.ClassName, e.onSite and "already on the website" or "NOT on the website" }
    if info.picId then bits[#bits + 1] = "rbxassetid://" .. info.picId end
    if info.titleModel then bits[#bits + 1] = "title found" elseif info.fields.category == "titles" then bits[#bits + 1] = "title NOT found" end
    subLbl.Text = table.concat(bits, "  ·  ")
    rawBox.Text = table.concat(info.lines, "\n")
    status("")
    preview.Image = ""
    if showTitlePreview(info) then
        previewNote.Text = ""
        return
    end
    previewNote.Text = "loading picture…"
    task.spawn(function()
        local bytes = imageBytes(info)
        if current ~= e then return end
        if bytes and getcustomasset and writefile then
            ensureFolder()
            previewCount = previewCount + 1
            local path = FOLDER .. "/_preview" .. previewCount .. ".png"
            local ok = pcall(writefile, path, bytes)
            if ok then
                local ok2, asset = pcall(getcustomasset, path)
                if ok2 then preview.Image = asset previewNote.Text = "" return end
            end
        end
        previewNote.Text = bytes and "picture found\n(no preview support)" or "no picture found"
    end)
end

-- list
local listGen = 0
local rows = {}
local function visible(e)
    if hideSkip and e.skip then return false end
    if missingOnly and e.onSite then return false end
    local q = norm(search.Text)
    if q ~= "" and not norm(e.name):find(q, 1, true) then return false end
    return true
end

local function refreshSummary()
    local missing = 0
    for _, e in ipairs(entries) do if not e.onSite and not e.skip then missing = missing + 1 end end
    summary.Text = missing .. " not on website   ·   " .. siteCount .. " on website   ·   " .. #entries .. " in game"
    return missing
end

local function refreshList()
    listGen = listGen + 1
    local gen = listGen
    for _, r in pairs(rows) do r:Destroy() end
    rows = {}
    refreshSummary()
    local made = 0
    for i, e in ipairs(entries) do
        if gen ~= listGen then return end
        if visible(e) then
            local b = mk("TextButton", {
                Size = UDim2.new(1, 0, 0, 26), BackgroundColor3 = (current == e) and ACCENT or FIELD, BorderSizePixel = 0,
                Text = e.name, TextColor3 = e.onSite and DIM or TEXT, Font = Enum.Font.Gotham, TextSize = 13,
                TextXAlignment = Enum.TextXAlignment.Left, TextTruncate = Enum.TextTruncate.AtEnd, LayoutOrder = i,
            }, listFrame)
            round(b, 6)
            mk("UIPadding", { PaddingLeft = UDim.new(0, 8), PaddingRight = UDim.new(0, 8) }, b)
            local tag = mk("TextLabel", {
                Size = UDim2.new(0, 40, 1, 0), Position = UDim2.new(1, -40, 0, 0), BackgroundTransparency = 1,
                Text = e.onSite and "site" or "NEW", TextColor3 = e.onSite and DIM or GREEN, Font = Enum.Font.GothamBold,
                TextSize = 10, TextXAlignment = Enum.TextXAlignment.Right,
            }, b)
            b.MouseButton1Click:Connect(function()
                for _, other in pairs(rows) do other.BackgroundColor3 = FIELD end
                b.BackgroundColor3 = ACCENT
                selectEntry(e)
            end)
            rows[e.name] = b
            made = made + 1
            if made % 120 == 0 then task.wait() end
        end
    end
end

btnMissing.MouseButton1Click:Connect(function()
    missingOnly = not missingOnly
    btnMissing.BackgroundColor3 = missingOnly and ACCENT or FIELD
    btnMissing.Text = missingOnly and "Not on website" or "All game items"
    refreshList()
end)
btnSkip.MouseButton1Click:Connect(function()
    hideSkip = not hideSkip
    btnSkip.BackgroundColor3 = hideSkip and ACCENT or FIELD
    refreshList()
end)
search:GetPropertyChangedSignal("Text"):Connect(function() refreshList() end)

copyList.MouseButton1Click:Connect(function()
    local names = {}
    for _, e in ipairs(entries) do if not e.onSite and not e.skip then names[#names + 1] = e.name end end
    copyList.Text = setClipboard(table.concat(names, "\n")) and ("Copied " .. #names .. " names") or "Your executor can't copy"
    task.delay(2, function() copyList.Text = "Copy list of items not on website" end)
end)

-- actions
btnCopy.MouseButton1Click:Connect(function()
    if not current then return status("Pick an item first") end
    local info = infoFor(current)
    readFields(info)
    local text = "name: " .. info.fields.name .. "\ncategory: " .. info.fields.category .. "\nprice/code: " .. info.fields.price
        .. "\nfrom: " .. info.fields.from .. "\nmaker: " .. info.fields.maker .. "\ntradable: " .. tostring(info.tradable) .. "\nnew tag: " .. tostring(info.isNew) .. "\n\n" .. table.concat(info.lines, "\n")
    status(setClipboard(text) and "Details copied" or "Your executor can't copy to the clipboard", GREEN)
end)

btnSvg.MouseButton1Click:Connect(function()
    if not current then return status("Pick an item first") end
    local info = infoFor(current)
    readFields(info)
    local svg, err = titleSvg(info)
    if not svg then return status("Can't make an SVG: " .. err, RED) end
    local saved = false
    if writefile then
        ensureFolder()
        saved = pcall(writefile, FOLDER .. "/" .. safeName(info.fields.name) .. ".svg", svg)
    end
    local copied = setClipboard(svg)
    status("SVG " .. (saved and ("saved to workspace/" .. FOLDER .. "/" .. safeName(info.fields.name) .. ".svg") or "ready")
        .. (copied and " and copied" or ""), GREEN)
end)

btnPng.MouseButton1Click:Connect(function()
    if not current then return status("Pick an item first") end
    local info = infoFor(current)
    readFields(info)
    status("Getting the picture…")
    local bytes = imageBytes(info)
    if not bytes then return status("No picture found for this item", RED) end
    if not writefile then return status("Your executor can't save files", RED) end
    ensureFolder()
    local path = FOLDER .. "/" .. safeName(info.fields.name) .. ".png"
    local ok = pcall(writefile, path, bytes)
    status(ok and ("PNG saved to workspace/" .. path) or "Couldn't save the file", ok and GREEN or RED)
end)

local sending = false
btnSend.MouseButton1Click:Connect(function()
    if not current or sending then return end
    local e = current
    local info = infoFor(e)
    readFields(info)
    local f = info.fields
    if f.name == "" then return status("The item needs a name", RED) end
    if f.category == "" then return status("Choose a category first (click the Category box)", RED) end
    sending = true
    task.spawn(function()
        if e.onSite then
            local art = { name = f.name, category = f.category ~= "" and f.category or nil }
            if f.category == "titles" then
                local svg = titleSvg(info)
                if not svg then sending = false return status("Can't send: no title design found for this title", RED) end
                art.svg = svg
            else
                status("Getting the picture…")
                local bytes = imageBytes(info)
                if not bytes then sending = false return status("No picture found for this item", RED) end
                local url, err = uploadPng(bytes, f.name)
                if not url then sending = false return status("Picture upload failed: " .. tostring(err), RED) end
                art.img = url
            end
            local id, err = replaceArt(art)
            sending = false
            if not id then return status("Couldn't replace it: " .. tostring(err), RED) end
            return status("✅ Replaced the " .. (art.svg and "SVG" or "picture") .. " of “" .. f.name .. "” on the website", GREEN)
        end
        local payload = {
            name = f.name, category = f.category, tradable = info.tradable, new = info.isNew == true,
            price = "", price_code_rarity = f.price ~= "" and f.price or nil,
            from = f.from ~= "" and f.from or "Recently Added<br>more info soon.",
            credits = f.maker ~= "" and f.maker or nil,
        }
        if f.category == "titles" then
            local svg = titleSvg(info)
            if not svg then sending = false return status("Can't send: no title design found for this title", RED) end
            payload.svg = svg
        end
        status("Getting the picture…")
        -- titles never get a picture (their design is the SVG); placeholders are never sent
        local bytes = (f.category ~= "titles") and imageBytes(info) or nil
        if bytes then
            status("Uploading the picture…")
            local url, err = uploadPng(bytes, f.name)
            if not url then
                sending = false
                return status("Picture upload failed: " .. tostring(err), RED)
            end
            payload.img = url
        end
        status("Adding to the website…")
        local id, err = createItem(payload)
        sending = false
        if not id then return status("Couldn't add it: " .. tostring(err), RED) end
        e.onSite = true
        siteNames[norm(f.name)] = true
        siteCount = siteCount + 1
        status("✅ Added “" .. f.name .. "” to the website" .. (bytes and "" or " (no picture found, add one on the site)"), GREEN)
        refreshList()
    end)
end)

------------------------------------------------------------------------ go
local function catEntry(name)
    local o = catalog:FindFirstChild(name)
    if not o then return nil end
    local c = CATEGORY_WORDS[tostring(child(o, "cat") or ""):lower()]
    return { name = name, category = c }
end

local function weeklyShopItems()
    local sale = workspace.WorkspaceVals:FindFirstChild("RotationSale")
    if not sale then return nil, "can't find this week's shop in the game" end
    local list = {}
    for _, v in ipairs(sale:GetChildren()) do
        if v:IsA("ValueBase") then list[#list + 1] = { name = v.Name, slot = tonumber(v.Value) or 99 } end
    end
    table.sort(list, function(x, y) return x.slot < y.slot end)
    local out = {}
    for _, it in ipairs(list) do
        local e = catEntry(it.name)
        out[#out + 1] = e or { name = it.name }
    end
    if #out == 0 then return nil, "the weekly shop is empty right now" end
    return out
end

local function starItems()
    local sale = workspace:FindFirstChild("EpicPass") and workspace.EpicPass:FindFirstChild("RotationSale")
    if not sale then return nil, "can't find the star rotation in the game" end
    local out = {}
    for _, v in ipairs(sale:GetChildren()) do
        local e = v:IsA("ValueBase") and catEntry(v.Name)
        if e then out[#out + 1] = e end -- things like "Minigame Choice x2" aren't wiki items, skipped
    end
    if #out == 0 then return nil, "the star rotation has no wiki items right now" end
    return out
end

local function sendRotationButton(kind, getter, label)
    return function()
        if sending then return end
        sending = true
        task.spawn(function()
            local items, err = getter()
            if not items then sending = false return status(err, RED) end
            local names = {}
            for _, it in ipairs(items) do names[#names + 1] = it.name end
            status("Sending " .. label .. ": " .. table.concat(names, ", ") .. "…")
            local ok, err2 = sendRotation(kind, items)
            sending = false
            if not ok then return status("Couldn't send " .. label .. ": " .. tostring(err2), RED) end
            status("✅ " .. label .. " updated: " .. table.concat(names, ", "), GREEN)
        end)
    end
end
btnWeekly.MouseButton1Click:Connect(sendRotationButton("weekly", weeklyShopItems, "weekly shop"))
btnStar.MouseButton1Click:Connect(sendRotationButton("weeklystar", starItems, "star rotation"))

task.spawn(function()
    summary.Text = "checking the website…"
    local ok, err = loadSite()
    if not ok then
        status("Couldn't read the website's item list (" .. tostring(err) .. "). Every item will show as new.", RED)
    end
    for _, e in ipairs(entries) do e.onSite = siteNames[norm(e.name)] == true end
    refreshList()
    if ok then
        local missing = refreshSummary()
        print("[EM Wiki] " .. missing .. " game items are not on the website")
    end
end)

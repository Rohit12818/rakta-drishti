"""Run with Python Playwright, Chromium, the built app and local Auth/Firestore emulators.
Set TEST_APP_PORT, TEST_AUTH_PORT, or TEST_FIRESTORE_PORT to override the local ports.
Use an isolated emulator. All accounts and records created by this test are synthetic.
"""
import os
import shutil
import asyncio
import base64
import json
import re
import uuid
from pathlib import Path
from urllib.parse import urlsplit
from playwright.async_api import async_playwright, expect

base = "http://127.0.0.1:" + os.getenv("TEST_APP_PORT", "4176")
firestore_host = "127.0.0.1:" + os.getenv("TEST_FIRESTORE_PORT", "8180")
auth_host = "127.0.0.1:" + os.getenv("TEST_AUTH_PORT", "9099")
origin = "http://" + firestore_host
auth_url = "http://" + auth_host + "/identitytoolkit.googleapis.com/v1/accounts:signUp?key=emulator"
config = json.loads((Path(__file__).resolve().parents[1] / "firebase-applet-config.json").read_text())
db = origin + "/v1/projects/" + config["projectId"] + "/databases/" + config["firestoreDatabaseId"] + "/documents/screenings"
photo = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+kDxcAAAAASUVORK5CYII=")
result = {"assessment":"Test screening","conjunctiva_color":"Fixture color","pallor_present":True,"anaemia_risk_category":"moderate","confidence":"medium","recommendation":"Fixture recommendation","disclaimer":"Synthetic fixture."}
launch_script = """
window.__FIREBASE_DEFAULTS__ = { emulatorHosts: { auth: "127.0.0.1:9099", firestore: "127.0.0.1:8180" } };
window.speechSynthesis.speak = speech => { window.testSpoken = speech.text; queueMicrotask(() => speech.onend?.()); };
"""
def passed(message):
    print("PASS", message, flush=True)

async def main():
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(executable_path=shutil.which("chromium"), args=["--no-proxy-server"])
        ctx = await browser.new_context(viewport={"width":1280,"height":850})
        await ctx.add_init_script(launch_script.replace("127.0.0.1:9099", auth_host).replace("127.0.0.1:8180", firestore_host))
        api_calls = []
        mode = {"value":"actual"}
        async def intercept(route):
            url = urlsplit(route.request.url)
            if url.hostname not in ("localhost","127.0.0.1"):
                return await route.abort()
            if url.path == "/api/screen":
                api_calls.append(route.request)
                choice = mode["value"]
                if choice=="invalid":
                    return await route.fulfill(status=200,json={"anaemia_risk_category":"low"})
                if choice=="reject":
                    return await route.fulfill(status=422,json={"error":"Image unsuitable"})
                if choice=="moderate":
                    return await route.fulfill(status=200,json=result)
            await route.continue_()
        await ctx.route("**/*",intercept)
        page=await ctx.new_page()
        errors=[]
        page.on("pageerror",lambda err:errors.append(str(err)))
        await page.goto(base)
        await page.get_by_role("button",name="Enter Training Mode").click()
        await page.get_by_role("button",name="Sim Moderate").click()
        run=page.get_by_role("button",name="Screen Eyelid with Rakta Drishti AI")
        await page.evaluate("""() => {
            const save = Storage.prototype.setItem;
            Storage.prototype.setItem = function(key, value) {
                if (key === 'rakta_training_records' && !window.saveAttempted) {
                    window.saveAttempted = true;
                    throw new DOMException('Test storage limit', 'QuotaExceededError');
                }
                return save.call(this, key, value);
            };
        }""")
        await run.click()
        await expect(page.get_by_role("alert")).to_contain_text("Saving could not be confirmed")
        await expect(page.locator("#btn-speak-result-report")).to_be_visible()
        await expect(page.get_by_text("Record Auto-Saved Successfully")).to_have_count(0)
        await page.get_by_role("button", name="Retry save").click()
        assert await page.evaluate("JSON.parse(sessionStorage.getItem('rakta_training_records')).length") == 1
        passed("a failed save retains the result and retry saves exactly one record")
        await expect(page.get_by_text("Saved in this training session.",exact=True)).to_be_visible()
        assert not api_calls
        passed("training preset and history save work without an AI or cloud request")
        language=page.get_by_role("combobox",name="Language")
        for lang,word in {"en":"Moderate","hi":"मध्यम","bn":"মাঝারি","te":"మధ్యస్థ","mr":"मध्यम","ta":"மிதமான","gu":"મધ્યમ","kn":"ಮಧ್ಯಮ","ml":"മിതമായ","or":"ମଧ୍ୟମ","pa":"ਦਰਮਿਆਨਾ","as":"মধ্যম"}.items():
            await language.select_option(lang)
            await page.locator("#btn-speak-result-report").click()
            assert word in await page.evaluate("window.testSpoken"),lang
        passed("moderate risk text sent to speech synthesis in all 12 languages")
        await language.select_option("hi")
        await page.get_by_role("button",name="View in Screening History Logs").click()
        await page.get_by_role("combobox",name="जोखिम स्तर").select_option("moderate")
        await expect(page.get_by_text("मध्यम · जोखिम स्तर",exact=True)).to_be_visible()
        await page.get_by_role("combobox",name="जोखिम स्तर").select_option("low")
        await expect(page.get_by_text("खोज से मेल खाने वाला कोई रिकॉर्ड नहीं मिला")).to_be_visible()
        passed("Hindi history labels, moderate risk filter, and empty search results")
        await language.select_option("en")
        await page.get_by_role("button",name="Exit training").click()
        await expect(page.get_by_label("ASHA Health Worker Email")).to_be_visible()
        assert await page.evaluate("sessionStorage.getItem('rakta_training_records')") is None
        passed("training logout clears tab-local screening history")
        email="qa-"+uuid.uuid4().hex+"@example.invalid"
        await page.get_by_role("button",name="Sign up for a new ASHA account").click()
        await page.get_by_label("ASHA Health Worker Email").fill(email)
        await page.get_by_label("Secure Password").fill("Emulator-Only-Test-482!")
        await page.get_by_role("button",name="Register New Account").click()
        await expect(page.get_by_label("Patient Identifier Code")).to_be_visible(timeout=15000)
        assert not await page.get_by_role("button",name="Sim Moderate").count()
        await page.locator('input[type=file]').set_input_files({"name":"fixture.png","mimeType":"image/png","buffer":photo})
        await expect(run).to_be_enabled()
        await run.click()
        await expect(page.get_by_role("alert")).to_contain_text("No risk category was issued",timeout=15000)
        code = (await api_calls[-1].response()).status
        assert code==503,code
        passed("individual sign-in plus real Express API correctly returns unavailable with no model key")
        token=api_calls[-1].headers["authorization"]
        for choice,message in [("reject","image could not be assessed"),("invalid","No risk category was issued")]:
            mode["value"]=choice
            await run.click()
            await expect(page.get_by_role("alert")).to_contain_text(message)
            assert not await page.locator("#btn-speak-result-report").count()
        passed("unassessable images and malformed replies produce no score or result card")
        mode["value"]="moderate"
        await run.click()
        await expect(page.get_by_text("Saved to cloud screening history.",exact=True)).to_be_visible(timeout=20000)
        await expect(page.get_by_text("ESTIMATED Hb",exact=True)).to_have_count(0)
        pid=await page.get_by_label("Patient Identifier Code").input_value()
        await page.get_by_role("button",name="View in Screening History Logs").click()
        await expect(page.get_by_text(pid,exact=True)).to_be_visible()
        await expect(page.get_by_text("Moderate · Risk Level",exact=True)).to_be_visible()
        passed("worker can persist a moderate screening and see the same category in history")
        # Inspect the fixture directly through the emulator's ordinary authenticated API.
        uid=json.loads(base64.urlsafe_b64decode(token.split('.')[1]+'==='))["sub"]
        query_url=db.rsplit("/screenings",1)[0]+":runQuery"
        query={"structuredQuery":{"from":[{"collectionId":"screenings"}],"where":{"fieldFilter":{"field":{"fieldPath":"ashaId"},"op":"EQUAL","value":{"stringValue":uid}}}}}
        reply=await ctx.request.post(query_url,headers={"Authorization":token},data=query)
        assert reply.ok,(reply.status,await reply.text())
        docs=[row["document"] for row in await reply.json() if "document" in row]
        assert len(docs)==1,docs
        assert docs[0]["fields"]["disposition"]["stringValue"]=="pending_phc_visit"
        read_url=origin+"/v1/"+docs[0]["name"]
        other=await ctx.request.post(auth_url,data={"email":"other-"+uuid.uuid4().hex+"@example.invalid","password":"Emulator-Test-Only","returnSecureToken":True})
        other_token=(await other.json())["idToken"]
        foreign=await ctx.request.get(read_url,headers={"Authorization":"Bearer "+other_token})
        assert foreign.status==403,foreign.status
        passed("Firestore retained one valid record, marked it for referral, and denied access to a different worker")
        assert (await ctx.request.post(base+"/api/screen",data={})).status==401
        passed("anonymous requests cannot access the screening API")
        await page.set_viewport_size({"width":390,"height":844})
        await page.get_by_role("button",name="Log out",exact=True).click()
        await expect(page.get_by_role("button",name="Enter Training Mode")).to_be_visible()
        assert not errors, errors
        passed("phone layout logout and no uncaught page errors")
        await browser.close()
asyncio.run(main())

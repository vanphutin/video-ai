import os
import asyncio
import dotenv
from openai import AzureOpenAI

dotenv.load_dotenv()

endpoint = os.getenv("AZURE_OPENAI_ENDPOINT", "").strip()
key = os.getenv("AZURE_OPENAI_KEY", "").strip()
api_version = os.getenv("AZURE_OPENAI_API_VERSION", "2024-12-01-preview")

print(f"Endpoint: {endpoint}")
print(f"Key: {key[:10]}...{key[-10:] if key else ''}")
print(f"API Version: {api_version}")

client = AzureOpenAI(
    azure_endpoint=endpoint,
    api_key=key,
    api_version=api_version
)

candidate_names = [
    "gpt-4o-mini",
    "gpt-4o",
    "gpt-35-turbo",
    "gpt-3.5-turbo",
    "gpt4o-mini",
    "gpt4o",
    "chat",
    "chat-gpt-4o-mini",
    "gpt-4o-mini-deployment",
    "gpt-4o-deployment",
    "my-deployment",
    "my-gpt-4o-mini",
    "deployment",
    "default",
    "main",
    "model"
]

async def try_deployment(name):
    try:
        # Run in a thread pool since client.chat.completions.create is synchronous
        resp = await asyncio.to_thread(
            client.chat.completions.create,
            model=name,
            messages=[{"role": "user", "content": "ping"}],
            max_tokens=5,
            timeout=5.0
        )
        return name, True, resp.choices[0].message.content.strip()
    except Exception as e:
        return name, False, str(e)

async def main():
    print(f"\nScanning {len(candidate_names)} candidate deployment names...")
    tasks = [try_deployment(name) for name in candidate_names]
    results = await asyncio.gather(*tasks)
    
    successes = []
    failures = []
    
    for name, success, info in results:
        if success:
            successes.append((name, info))
            print(f"✅ FOUND DEPLOYMENT: '{name}' -> response: {info}")
        else:
            failures.append((name, info))
            # If the error is not DeploymentNotFound, it might be something else
            if "DeploymentNotFound" not in info:
                print(f"⚠️ Deployment '{name}' returned other error: {info}")
                
    if successes:
        print("\n🎉 Success! Use one of the following deployment names:")
        for name, info in successes:
            print(f"  - {name}")
    else:
        print("\n❌ None of the candidate deployment names succeeded.")
        print("Please check if a deployment has been created on the Azure OpenAI Studio / Azure AI Foundry portal.")

if __name__ == "__main__":
    asyncio.run(main())

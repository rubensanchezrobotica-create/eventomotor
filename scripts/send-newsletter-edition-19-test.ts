import {
  NewsletterEdition19TestSendError,
  executeNewsletterEdition19TestSend,
  newsletterEdition19TestEnvironmentFromProcess,
  parseNewsletterEdition19TestArguments,
} from "@/lib/newsletter/edition-19-test-send.server";

async function main(): Promise<void> {
  const request = parseNewsletterEdition19TestArguments(process.argv.slice(2));
  await executeNewsletterEdition19TestSend({
    request,
    environment: newsletterEdition19TestEnvironmentFromProcess(request.send),
    logger: (message) => console.log(message),
  });
}

void main().catch((error: unknown) => {
  if (error instanceof NewsletterEdition19TestSendError) {
    console.error(error.message);
  } else {
    console.error("Edition 19 protected test failed safely.");
  }
  process.exitCode = 1;
});

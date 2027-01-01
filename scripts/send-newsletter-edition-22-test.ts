import {
  NewsletterEdition22TestSendError,
  executeNewsletterEdition22TestSend,
  newsletterEdition22TestEnvironmentFromProcess,
  parseNewsletterEdition22TestArguments,
} from "@/lib/newsletter/edition-22-test-send.server";

async function main(): Promise<void> {
  const request = parseNewsletterEdition22TestArguments(process.argv.slice(2));
  await executeNewsletterEdition22TestSend({
    request,
    environment: newsletterEdition22TestEnvironmentFromProcess(request.send),
    logger: (message) => console.log(message),
  });
}

void main().catch((error: unknown) => {
  if (error instanceof NewsletterEdition22TestSendError) {
    console.error(error.message);
  } else {
    console.error("Edition 22 protected test failed safely.");
  }
  process.exitCode = 1;
});

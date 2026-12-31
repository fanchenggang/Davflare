# Cloudflare R2 vs Amazon S3 pricing calculator

Compare monthly Standard storage, requests and internet downloads. A 100 GB personal drive costs $1.35 or $1.67 on R2 and $3.20 on S3 under the assumptions below.

## What changes when downloads grow?

Keep 100 GB for a full month, make 100,000 PUT/LIST and 1 million GET/HEAD requests, and start with 100 GB of AWS free transfer left. At 20 GB of downloads, S3 costs $2.30 for storage, $0.50 for writes and $0.40 for reads.

Change downloads to 300 GB. The additional 200 billable GB cost $18, bringing S3 to **$21.20**. R2 stays at **$1.35 or $1.67** with the same request counts. If other AWS services used the full allowance, enter 0 and S3 rises to **$30.20**.

## Which rates apply?

- **R2 Standard** includes 10 GB-month, 1 million A and 10 million B requests per account each month. Storage rounds up to whole GB-months and each request class to millions. Additional A and B requests cost $4.50 and $0.36 per million respectively. Direct internet transfer is free.
- **S3 Standard** in us-east-1 charges $0.023 per GB-month, $0.005 per 1,000 PUT/LIST and $0.0004 per 1,000 GET/HEAD. The first 100 GB of internet transfer is shared across eligible AWS services and regions. Downloads beyond this allowance cost $0.09/GB in the first paid tier.

## How to use your bill

Use each provider’s billed GB, which may represent different byte counts. S3 uses 1,073,741,824 bytes per storage GB. R2 averages daily storage peaks. Enter monthly account totals before R2 allowances. For S3, check the remaining transfer allowance. The model assumes first-tier rates and excludes credits, taxes, compute, CDN and migration.

For a private archive, start with storage and request counts. For public images, use origin traffic after caching. Check the cost of moving existing files out of S3 separately.

[Estimate R2 alone](../r2-storage-costs/) · [Set up a personal R2 drive](../deploy-cloudflare-workers/) · [Connect S3 with Docker](../docker-s3/)

[Cloudflare R2](https://developers.cloudflare.com/r2/pricing/) · [Amazon S3](https://aws.amazon.com/s3/pricing/) · [AWS Data Transfer](https://aws.amazon.com/ec2/pricing/on-demand/) · 2026-12-31

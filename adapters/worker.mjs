import { mount } from "./sdk.mjs";
import { s3 } from "./s3.mjs";
import { googleDrive, oneDrive, releases } from "./cloud.mjs";
export default mount({ s3, github: releases, onedrive: oneDrive, google: googleDrive });

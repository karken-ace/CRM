Please keep workflow.md, and requirements.md as the initial one

Sometimes, I have faced this error "{
   "error": {
      "message": "There have been too many calls to this ad-account. Wait a bit and try again. For more info, please refer to https://developers.facebook.com/docs/graph-api/overview/rate-limiting#ads-management.",
      "type": "OAuthException",
      "code": 80004,
      "error_subcode": 2446079,
      "fbtrace_id": "AO_JhYR2pU9rllbl3DGWPL-"
   }
}"

API request failed: 400 Client Error: Bad Request for url: https://graph.facebook.com/v22.0/act_1126322001750975/campaigns?limit=100&fields=id,name,status,objective,created_time,updated_time,daily_budget,lifetime_budget&access_token=EAAXFwuxJaZBIBRG5sNsnNZBZC5lEmvObONyrFamvUjDCtoxYByNIzNOlsDF7sZAqDh0Hldkk9usaHRfM6FFsWjl2RI4oAyQQJutqR8BHZCyIE18tUbazaU5XGccAVMy61ZBFFJlhZAKRdT89esP9iM5Kw3YHp9Wa10hdZBTWkEHAAFZCeawMseBFlwVsD8AUueAZCn&appsecret_proof=3576ea090b9b143cf46dcc819917158fca7c16882a42ba7d2bcb129287c3968a


This is because of too many requests with the same account.
How can I fix this? Please let me know about your plan and questions before proceeding.
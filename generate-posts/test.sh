curl -X POST https://token-plan.ap-southeast-1.maas.aliyuncs.com/compatible-mode/v1/images/generations \
--header 'Content-Type: application/json' \
--header "Authorization: Bearer sk-sp-H.IIRPH.xpFJ.MEUCIQDdaySw7Eer-DHeC2GVaB4JxS-xWvNnVZpl0cHzDJ_FYwIgCBd3l-Fkz4SBUHqEzq_rg8srsUtpT_mqiAHxtGdvRuA" \
--data '{
    "model": "qwen-image-3.0",
    "prompt": "generate the image of a boat",
    "size": "512x512",
    "n": 1,
    "prompt_extend": true
}'

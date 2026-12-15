-- Business identifiers are unique: two POs can never share a title.
CREATE UNIQUE INDEX "PolicyDocument_title_key" ON "PolicyDocument"("title");
